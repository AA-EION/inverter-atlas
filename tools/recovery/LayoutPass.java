//@category Recovery
// Focused second pass. Start from the observed entry PCs before discovering
// callers, so a computed jump in a caller cannot absorb the table builder.
import ghidra.app.script.GhidraScript;
import ghidra.app.decompiler.*;
import ghidra.program.model.address.*;
import ghidra.program.model.listing.*;
import java.io.*;
import java.util.*;
public class LayoutPass extends GhidraScript {
 public void run() throws Exception {
  String file=getScriptArgs()[0];
  AddressSpace space=currentProgram.getMemory().getBlocks()[0].getStart().getAddressSpace();
  boolean display=space.getAddressableUnitSize()==1;
  String[] rows=display?new String[]{
   "e128 append_screen_descriptor","e796 match_screen_descriptor","ed4d update_screen_selector",
   "9cb8 record_word_address","9cc4 stage_word_address","99d4 refresh_test_records",
   "b6ae sample_panel_keys","d2ce display_variable_transfer"
  }:new String[]{
   "ad2a6 find_grid_descriptor","ad773 resolve_grid_parameter","aa06b grid_address_group",
   "ac1ad scale_voltage_threshold","a4767 prepare_grid_write","a4614 initialize_grid_limits",
   "a867f grid_validation_entry"
  };
  List<Function> functions=new ArrayList<>();
  for(String row:rows){
   String[] s=row.split(" ");
   Address a=space.getAddress(Long.parseLong(s[0],16),true);
   if(getInstructionAt(a)==null)disassemble(a);
   Function f=getFunctionAt(a);
   if(f==null)f=createFunction(a,s[1]);
   if(f==null)throw new IOException("Cannot separate "+row);
   f.setName(s[1],ghidra.program.model.symbol.SourceType.USER_DEFINED);
   functions.add(f);
  }
  DecompInterface dec=new DecompInterface();
  if(!dec.openProgram(currentProgram))throw new IOException(dec.getLastMessage());
  int success=0;
  try(PrintWriter p=new PrintWriter(file+".pseudo.c")){
   p.println("/* Ghidra estimates. Function names are annotations. Unresolved types, calls and hardware effects remain. */");
   for(Function f:functions){
    DecompileResults r=dec.decompileFunction(f,12,monitor);
    p.println("\n/* "+f.getEntryPoint()+" "+f.getName()+" */");
    if(r.decompileCompleted()&&r.getDecompiledFunction()!=null){
     p.println(r.getDecompiledFunction().getC());success++;
    }else p.println("/* Decompilation unavailable. Refer to the full assembly. */");
   }
  }finally{dec.dispose();}
  println("LAYOUT functions="+functions.size()+" generated="+success);
 }
}
