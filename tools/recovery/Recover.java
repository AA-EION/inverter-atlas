// Static extraction. Does not execute target code.
//@category Recovery
import ghidra.app.script.GhidraScript;
import ghidra.app.decompiler.*;
import ghidra.program.model.address.*;
import ghidra.program.model.listing.*;
import ghidra.program.model.mem.*;
import ghidra.program.model.data.*;
import ghidra.program.model.symbol.*;
import java.io.*;
import java.util.*;
import java.nio.file.*;

public class Recover extends GhidraScript {
    Address base;
    Address at(long word) { return base.getAddressSpace().getAddress(word,true); }
    public void run() throws Exception {
        String[] args = getScriptArgs();
        String out=args[0];
        boolean secondRelease=Files.readString(Paths.get(out).getParent().getParent().resolve("profile.txt")).strip().equals("hesp-833");
        Memory mem=currentProgram.getMemory();
        base=mem.getBlock(".text")==null?mem.getBlocks()[0].getStart():mem.getBlock(".text").getStart();
        int unit=base.getAddressSpace().getAddressableUnitSize();
        println("INPUT "+base+" unit="+unit+" size="+mem.getBlock(base).getSize());
        Set<Long> entries=new LinkedHashSet<>();
        for(String line:Files.readAllLines(Paths.get(out+".roots"))) entries.add(Long.parseLong(line,16));
        for(int j=1;j<args.length;j+=3){
            byte[] data=new byte[Integer.parseInt(args[j+2],16)];
            if(mem.getBytes(base.add(Integer.parseInt(args[j],16)),data)!=data.length) throw new IOException();
            mem.createInitializedBlock("possible_ram_"+j,at(Long.parseLong(args[j+1],16)),new ByteArrayInputStream(data),data.length,monitor,false);
        }
        List<long[]> tables=new ArrayList<>();
        if(unit==1){
            for(String row:Files.readAllLines(Paths.get(out+".inline"))){
                long[] t=Arrays.stream(row.split(" ")).mapToLong(x->Long.parseLong(x,16)).toArray();
                tables.add(t);
                createData(at(t[0]),new ArrayDataType(ByteDataType.dataType,(int)t[1],1));
            }
        }
        for(long v:entries) {
            Address a=at(v);
            if(mem.contains(a) && getInstructionContaining(a)==null) disassemble(a);
        }
        // Additional candidate functions after a decoded return within known text ranges.
        if(unit==2 && !out.endsWith("cla")){
            for(int round=0;round<40;round++){
                List<Address> next=new ArrayList<>();
                for(Instruction i:currentProgram.getListing().getInstructions(true)){
                    String op=i.getMnemonicString();
                    if(!op.equals("LRETR")&&!op.equals("IRET"))continue;
                    Address a=i.getMaxAddress().next();
                    if(a==null||!mem.contains(a)||getInstructionContaining(a)!=null)continue;
                    long w=a.getAddressableWordOffset();
                    if(!((secondRelease&&((w>=0x90400&&w<0xafa00)||(w>=0x14000&&w<0x19ade)||(w>=0x3f1d85&&w<0x3f2060)))||(w>=0x8fd2a&&w<0xadd34)||(w>=0x15000&&w<0x1a429)||
                         (w>=0x8030&&w<0x8306)||(w>=0x3f02da&&w<0x3f1d85)||
                         (w>=0x3f610c&&w<0x3f67ff)))continue;
                    if(mem.getShort(a)!=0)next.add(a);
                }
                if(next.size()==0)break;
                int added=0;
                for(Address a:next)if(getInstructionContaining(a)==null && disassemble(a)){
                    entries.add(a.getAddressableWordOffset());added++;
                }
                if(added==0)break;
            }
        }
        for(long[] t:tables){
            for(int k=3;k<t.length;k++) if(getInstructionContaining(at(t[k]))==null) disassemble(at(t[k]));
        }
        for(long[] t:tables){
            Instruction i=getInstructionAt(at(t[0]-3));
            if(i==null)continue;
            if(t[2]==0x6601||t[2]==0x650e)i.setFallThrough(at(t[3]));
            else{
                i.setFallThrough(null);
                for(int k=3;k<t.length;k++)i.addMnemonicReference(at(t[k]),RefType.COMPUTED_JUMP,SourceType.ANALYSIS);
            }
        }
        for(int pass=0; pass<2;pass++){
            for(Instruction i:currentProgram.getListing().getInstructions(true)){
                if(i.getFlowType().isCall()) for(Address a:i.getFlows())
                    if(mem.contains(a)) entries.add(a.getAddressableWordOffset());
            }
            for(long v:entries){
                Address a=at(v);
                if(getInstructionAt(a)!=null && getFunctionContaining(a)==null)
                    createFunction(a,"sub_"+Long.toHexString(v));
            }
        }
        try(PrintWriter p=new PrintWriter(out+".asm")){
            for(Instruction i:currentProgram.getListing().getInstructions(true)){
                Function f=getFunctionAt(i.getAddress());
                if(f!=null)p.println("\n"+f.getName()+":");
                p.printf("%06x  %-12s  %s%n",i.getAddress().getAddressableWordOffset(),HexFormat.of().formatHex(i.getBytes()),i);
            }
        }
        DecompInterface dec=new DecompInterface();
        if(!dec.openProgram(currentProgram))throw new IOException(dec.getLastMessage());
        int n=0,success=0;
        try(PrintWriter p=new PrintWriter(out+".pseudo.c");PrintWriter ix=new PrintWriter(out+".tsv")){
            p.println("/* Ghidra estimates only. Types, calling conventions, data boundaries and hardware effects are uncertain. */");
            ix.println("address\tname\tline_status");
            for(Function f:currentProgram.getFunctionManager().getFunctions(true)){
                n++;
                DecompileResults r=dec.decompileFunction(f,10,monitor);
                boolean ok=r.decompileCompleted()&&r.getDecompiledFunction()!=null;
                ix.printf("%06x\t%s\t%s%n",f.getEntryPoint().getAddressableWordOffset(),f.getName(),ok?"generated":"unavailable");
                p.println("\n/* "+f.getEntryPoint()+" "+f.getName()+" */");
                if(ok){p.println(r.getDecompiledFunction().getC());success++;}
                else p.println("/* No pseudocode. See assembly. */");
            }
        }finally{dec.dispose();}
        println("RESULT functions="+n+" generated="+success);
    }
}
