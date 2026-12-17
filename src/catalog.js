'use strict'
// A family adapter only receives a complete, verified set. Filenames are
// hints for the file chooser. Neither folder names nor ratings identify code.
const catalog = (() => {
  const profiles = typeof module === 'undefined' ? atlasProfiles : require('../profiles/hesp.json')

  function candidates(name, size) {
    if (!/\.(bin|icl|rebuilt)$/i.test(name)) return []
    return Object.entries(profiles).flatMap(([id, profile]) =>
      Object.entries(profile.files).filter(([, spec]) => spec.bytes === size)
        .map(([role, spec]) => ({id, role, sha256: spec.sha256})))
  }

  function select(matches, id) {
    const profile = profiles[id]
    if (!profile) throw Error('Select a supported release.')
    const files = {}
    const missing = []
    for (const role of Object.keys(profile.files)) {
      const file = matches.find(row => row.id === id && row.role === role)
      if (file) files[role] = file.data
      else missing.push(role)
    }
    if (missing.length) throw Error('Missing or mismatched files for '+profile.version+' — '+missing.join(', '))
    return {id, profile, files}
  }

  async function browser(files, id) {
    const matches = []
    if (!globalThis.crypto?.subtle) throw Error('Open the local page in a browser with Web Crypto enabled.')
    for (const file of files) {
      const allowed = candidates(file.name, file.size).filter(row => row.id === id)
      if (!allowed.length) continue
      const data = new Uint8Array(await file.arrayBuffer())
      const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', data))
      const hash = Array.from(digest, b => b.toString(16).padStart(2,'0')).join('')
      for (const row of allowed) if (row.sha256 === hash) matches.push({...row, data})
    }
    return select(matches, id)
  }

  function local(dir, id) {
    if (!dir) throw Error('Set ATLAS_DIR to a private release directory.')
    const fs=require('node:fs'), path=require('node:path'), crypto=require('node:crypto')
    const matches=[]
    function walk(root, depth) {
      for (const entry of fs.readdirSync(root,{withFileTypes:true})) {
        if (entry.name.startsWith('.')) continue
        const file=path.join(root,entry.name)
        if (entry.isDirectory() && depth<2) walk(file,depth+1)
        if (!entry.isFile() || !/\.(bin|icl|rebuilt)$/i.test(entry.name)) continue
        const options=candidates(entry.name,fs.statSync(file).size).filter(row=>row.id===id)
        if (!options.length) continue
        const data=fs.readFileSync(file)
        const hash=crypto.createHash('sha256').update(data).digest('hex')
        for(const row of options) if(hash===row.sha256)matches.push({...row,data})
      }
    }
    walk(dir,0)
    return select(matches,id)
  }
  return {profiles, candidates, select, browser, local}
})()
if(typeof module!=='undefined')module.exports=catalog
