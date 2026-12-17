import AppKit
import WebKit

// Each request evaluates the compiled C code against a fresh set of inputs.
func decision(_ words: [Int]) -> [[String: Any]]? {
    guard words.count == 9, words.allSatisfy({ (0...65535).contains($0) }),
          words[3] <= 1024, words[7] <= 2, [2,4].contains(words[8]) else { return nil }
    let w = words.map { UInt16($0) }
    return [832,833].map { release in
        let r = atlas_decide(Int32(release), w[0],w[1],w[2],w[3],w[4],w[5],w[6],w[7],w[8])
        let pairs = [[Int(r.key1),Int(r.value1)],[Int(r.key2),Int(r.value2)]]
        return ["status":Int(r.status), "after":Int(r.after), "pending":Int(r.pending),
                "writes":Array(pairs.prefix(Int(r.changes)))]
    }
}

@MainActor
final class App: NSObject, NSApplicationDelegate, WKUIDelegate, WKNavigationDelegate,
                 WKScriptMessageHandlerWithReply, WKScriptMessageHandler {
    private let resources = Bundle.main.resourceURL!
    private let shell = NSView()
    private let modes = NSSegmentedControl(labels:["Firmware package","Reconstructed C","3D room"],
                                          trackingMode:.selectOne, target:nil, action:nil)
    private var window: NSWindow!
    private var pages: [WKWebView] = []
    private let testing = CommandLine.arguments.contains("--ui-test")

    func applicationDidFinishLaunching(_ notification: Notification) {
        installMenu()
        let bounds = NSScreen.main?.visibleFrame.size ?? NSSize(width:1300,height:900)
        window = NSWindow(contentRect:NSRect(x:0,y:0,width:min(1360,bounds.width-40),height:min(930,bounds.height-56)),
                          styleMask:[.titled,.closable,.miniaturizable,.resizable],
                          backing:.buffered,defer:false)
        window.title = "Inverter Atlas"
        window.minSize = NSSize(width:740,height:550)
        window.contentView = shell
        modes.target = self
        modes.action = #selector(selectPage)
        modes.selectedSegment = 0
        modes.translatesAutoresizingMaskIntoConstraints = false
        shell.addSubview(modes)
        NSLayoutConstraint.activate([
            modes.centerXAnchor.constraint(equalTo:shell.centerXAnchor),
            modes.topAnchor.constraint(equalTo:shell.topAnchor,constant:10)
        ])
        for (i,file) in ["index.html","study.html","equipment-room.html"].enumerated() {
            let config = WKWebViewConfiguration()
            if testing { config.websiteDataStore = .nonPersistent() }
            if i == 1 {
                config.userContentController.addScriptMessageHandler(self,contentWorld:.page,name:"decision")
            } else if i == 0 {
                config.userContentController.add(self,name:"save")
            }
            let view = WKWebView(frame:.zero,configuration:config)
            view.uiDelegate = self
            view.navigationDelegate = self
            view.translatesAutoresizingMaskIntoConstraints = false
            shell.addSubview(view)
            NSLayoutConstraint.activate([
                view.topAnchor.constraint(equalTo:modes.bottomAnchor,constant:10),
                view.leadingAnchor.constraint(equalTo:shell.leadingAnchor),
                view.trailingAnchor.constraint(equalTo:shell.trailingAnchor),
                view.bottomAnchor.constraint(equalTo:shell.bottomAnchor)
            ])
            pages.append(view)
            view.loadFileURL(resources.appendingPathComponent(file), allowingReadAccessTo:resources)
        }
        selectPage()
        window.center()
        if testing {
            DispatchQueue.main.asyncAfter(deadline:.now()+35) { self.fail("Timed out loading the local app") }
        } else {
            window.makeKeyAndOrderFront(nil)
            NSApp.activate(ignoringOtherApps:true)
        }
    }

    @objc private func selectPage() {
        for (index,view) in pages.enumerated() { view.isHidden = index != modes.selectedSegment }
    }

    @objc private func home() {
        modes.selectedSegment = 0
        selectPage()
        pages[0].loadFileURL(resources.appendingPathComponent("index.html"), allowingReadAccessTo:resources)
    }

    private func installMenu() {
        let bar = NSMenu()
        let app = NSMenu()
        let appItem = NSMenuItem()
        bar.addItem(appItem)
        appItem.submenu = app
        let reset = app.addItem(withTitle:"Choose Another Package",action:#selector(home),keyEquivalent:"o")
        reset.target = self
        app.addItem(withTitle:"Quit Inverter Atlas",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        let edit = NSMenu(title:"Edit")
        let editItem = NSMenuItem()
        bar.addItem(editItem)
        editItem.submenu = edit
        for (name,key) in [("Cut","x"),("Copy","c"),("Paste","v"),("Select All","a")] {
            edit.addItem(withTitle:name,action:NSSelectorFromString(name == "Select All" ? "selectAll:" : name.lowercased()+":"),keyEquivalent:key)
        }
        NSApp.mainMenu = bar
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication) -> Bool { true }

    func webView(_ webView:WKWebView, decidePolicyFor action:WKNavigationAction,
                 decisionHandler:@escaping (WKNavigationActionPolicy)->Void) {
        guard let url = action.request.url, url.isFileURL,
              url.deletingLastPathComponent().standardizedFileURL.path == resources.standardizedFileURL.path,
              ["index.html","study.html","equipment-room.html"].contains(url.lastPathComponent)
        else { decisionHandler(.cancel); return }
        if action.targetFrame == nil && url.lastPathComponent == "equipment-room.html" {
            modes.selectedSegment = 2
            selectPage()
            decisionHandler(.cancel)
        } else { decisionHandler(.allow) }
    }

    func webView(_ webView:WKWebView, runOpenPanelWith parameters:WKOpenPanelParameters,
                 initiatedByFrame frame:WKFrameInfo, completionHandler:@escaping ([URL]?) -> Void) {
        guard frame.isMainFrame, webView === pages[0] else { completionHandler(nil); return }
        let panel = NSOpenPanel()
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.canChooseFiles = !parameters.allowsDirectories
        panel.allowsMultipleSelection = !parameters.allowsDirectories && parameters.allowsMultipleSelection
        panel.beginSheetModal(for:window) { result in completionHandler(result == .OK ? panel.urls : nil) }
    }

    func userContentController(_ controller:WKUserContentController, didReceive message:WKScriptMessage,
                               replyHandler:@escaping @MainActor (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.webView === pages[1],
              let words = message.body as? [Int], let result = decision(words)
        else { replyHandler(nil,"Invalid experiment inputs"); return }
        replyHandler(result,nil)
    }

    func userContentController(_ controller:WKUserContentController, didReceive message:WKScriptMessage) {
        guard message.frameInfo.isMainFrame, message.webView === pages[0],
              message.name == "save", let text = message.body as? String else { return }
        let panel = NSSavePanel()
        panel.nameFieldStringValue = "Firmware activity.txt"
        panel.beginSheetModal(for:window) { result in
            if result == .OK, let url = panel.url {
                do { try text.write(to:url,atomically:true,encoding:.utf8) }
                catch { NSApp.presentError(error) }
            }
        }
    }

    private var checked = Set<Int>()
    private func fail(_ message:String) -> Never {
        FileHandle.standardError.write(Data((message+"\n").utf8))
        exit(1)
    }

    // Run inside the signed bundle so resources and WebKit bindings are exercised.
    func webView(_ view: WKWebView, didFinish navigation: WKNavigation!) {
        guard testing, let index = pages.firstIndex(of:view) else { return }
        let checks = [
          "return !!crypto.subtle && document.querySelectorAll('#package option').length === 2 && typeof startAtlas === 'function'",
          """
          const run = v => window.webkit.messageHandlers.decision.postMessage(v)
          const [a,b] = await run([0xe403,0,9,10,6000,55,50,1,2])
          const [c,d] = await run([0xe403,0,24,0,6000,55,50,1,2])
          const [e,f] = await run([0xe400,0,6001,0,6000,55,50,1,2])
          return a.pending===12 && a.writes[1][0]===0xe20f && b.pending===11 &&
                 c.status===3 && d.status===0 && e.status===3 && f.status===-1 &&
                 !!document.getElementById('experiment')
          """,
          "return !!document.querySelector('canvas') && !!document.querySelector('[data-view]')"
        ]
        view.callAsyncJavaScript(checks[index],arguments:[:],in:nil,in:.page) { result in
            switch result {
            case .success(let value):
                guard value as? Bool == true else { self.fail("Failed page check \(index)") }
                self.checked.insert(index)
                if self.checked.count == 3 {
                    print("Mac app passed · package loader, native C decisions and equipment room")
                    exit(0)
                }
            case .failure(let error): self.fail(error.localizedDescription)
            }
        }
    }
}

private func checkBundle() {
    func fail(_ reason: String) -> Never {
        FileHandle.standardError.write(Data(("Mac check failed: " + reason + "\n").utf8))
        exit(1)
    }
    for (page, marker) in [("index","function startAtlas("), ("study","id=\"experiment\""),
                           ("equipment-room","data-view")] {
        guard let url = Bundle.main.url(forResource:page,withExtension:"html"),
              let text = try? String(contentsOf:url,encoding:.utf8),
              text.contains(marker) else { fail("Missing or incomplete " + page) }
    }
    let args = [0xe403,0,9,10,6000,55,50,1,2]
    guard let rows = decision(args),
          rows[0]["pending"] as? Int == 12, rows[1]["pending"] as? Int == 11,
          rows[0]["writes"] as? [[Int]] == [[0xe403,9],[0xe20f,1]],
          rows[1]["writes"] as? [[Int]] == [[0xe403,9]],
          decision([0xe403,0,24,0,6000,55,50,1,2])?[0]["status"] as? Int == 3,
          decision([0xe403,0,24,0,6000,55,50,1,2])?[1]["status"] as? Int == 0,
          decision([0xe400,0,6001,0,6000,55,50,1,2])?[0]["status"] as? Int == 3,
          decision([0xe400,0,6001,0,6000,55,50,1,2])?[1]["status"] as? Int == -1,
          decision([0xe403,0,0,1025,6000,55,50,1,2]) == nil
    else { fail("Native controller decision regression") }
    print("Mac bundle passed · three HTML resources and native controller decisions (headless)")
}

@main
struct Main {
    @MainActor static func main() {
        // Headless CI and restricted shells cannot register an AppKit process.
        // This path must run before constructing NSApplication, NSView or App.
        if CommandLine.arguments.dropFirst().first == "--decision" {
            let arguments = CommandLine.arguments.dropFirst(2)
            guard arguments.count == 9, let rows = decision(arguments.compactMap { Int($0) }),
                  let data = try? JSONSerialization.data(withJSONObject:rows) else {
                FileHandle.standardError.write(Data("Expected nine valid decimal test inputs.\n".utf8))
                exit(2)
            }
            FileHandle.standardOutput.write(data)
            return
        }
        if CommandLine.arguments.contains("--self-test") {
            checkBundle()
            return
        }
        // A graphical run requires a logged-in macOS session.
        guard CGSessionCopyCurrentDictionary() != nil else {
            FileHandle.standardError.write(Data("No desktop session. Use --self-test for a headless check.\n".utf8))
            exit(1)
        }
        let app = NSApplication.shared
        let delegate = App()
        app.delegate = delegate
        app.setActivationPolicy(CommandLine.arguments.contains("--ui-test") ? .accessory : .regular)
        withExtendedLifetime(delegate) { app.run() }
    }
}
