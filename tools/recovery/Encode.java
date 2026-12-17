// Assemble text using a language service only. Never opens the vendor binaries.
//@category Recovery
import ghidra.app.script.GhidraScript;
import ghidra.app.plugin.assembler.*;
import ghidra.program.model.lang.*;
import ghidra.program.util.DefaultLanguageService;
import ghidra.program.model.address.AddressSpace;
import java.util.*;
import java.nio.file.*;
import java.io.*;

public class Encode extends GhidraScript {
    // Preserve distinct encodings with the same spelling in the C28x disassembler.
    private byte[] encode(Assembler asm,AddressSpace space,long pc,String op) throws Exception {
        var at=space.getAddress(pc,true);
        if(op.startsWith("BIT.")){
            String[] fields=op.substring(4).split("[ ,]");
            int opcode=switch(fields[0]){
                case "CLR"->0xc2; case "CPL"->0xb2; case "SETB"->0xd2;
                case "JB"->0x20; case "JNB"->0x30; case "ORL"->0x72;
                case "MOV"->fields[1].equals("CY")?0xa2:0x92;
                default->throw new IllegalArgumentException(op);
            };
            int bit=Integer.decode(fields[fields[1].equals("CY")?2:1]);
            if(bit<0||bit>255)throw new IllegalArgumentException(op);
            if(opcode==0x20||opcode==0x30){
                long rel=Long.decode(fields[2])-pc-3;
                if(rel< -128||rel>127)throw new IllegalArgumentException(op);
                return new byte[]{(byte)opcode,(byte)bit,(byte)rel};
            }
            return new byte[]{(byte)opcode,(byte)bit};
        }
        if(op.startsWith("MOV32.FPU ")){
            String src=op.replace("MOV32.FPU ","MOV32 ");
            byte[] b=asm.assembleLine(at,src);
            if(b[1]==(byte)0xbf && b[3]==15)
                return new byte[]{3,(byte)0xe2,b[0],(byte)((b[2]>>2)-4)};
            if(b[0]==3&&b[1]==(byte)0xe2)return b;
            throw new IllegalArgumentException(op);
        }
        if(op.startsWith("MOV32.MAP ")){
            byte[] b=asm.assembleLine(at,op.replace("MOV32.MAP ","MOV32 "));
            if((b[1]!=(byte)0xbf&&b[1]!=(byte)0xbd)||b[3]!=15)throw new IllegalArgumentException(op);
            b[2]|=2;
            return b;
        }
        if(op.startsWith("MOVH ")&&op.contains("ACC<<#field")){
            int k=Integer.parseInt(op.substring(op.lastIndexOf("field")+5));
            if(k<0||k>7)throw new IllegalArgumentException(op);
            byte[] b=asm.assembleLine(at,op.substring(0,op.indexOf("field"))+"2..8");
            b[3]=(byte)k;
            return b;
        }
        if(op.startsWith("RPTB ")&&op.endsWith(",@AR6")){
            byte[] b=asm.assembleLine(at,op.replace(",@AR6",",loc16"));
            b[2]=(byte)0xa6;
            return b;
        }
        if(op.matches("NORM ACC,XAR[0-7]--"))
            return new byte[]{(byte)(0x70+(op.charAt(12)-'0')),(byte)0xff};
        return asm.assembleLine(at,op);
    }
    public void run() throws Exception {
        String[] args=getScriptArgs();
        for(String n:List.of("controller","grid","cla","display")){
            String id=switch(n){
                case "cla"->"TMS320C28x:LE:32:cla";
                case "display"->"8051:BE:16:default";
                default->"TMS320C28x:LE:32:default";
            };
            Language lang=DefaultLanguageService.getLanguageService().getLanguage(new LanguageID(id));
            Assembler asm=Assemblers.getAssembler(lang);
            AddressSpace space=lang.getDefaultSpace();
            Map<String,String> cache=new HashMap<>();
            int count=0,errors=0;
            try(PrintWriter out=new PrintWriter(Paths.get(args[1],n+".enc").toFile())){
                for(String s:Files.readAllLines(Paths.get(args[0],n+".s"))){
                    if(s.isBlank()||s.startsWith(";")||s.endsWith(":"))continue;
                    String[] fields=s.split("\\s+",3);
                    String op=fields[2];
                    long pc=Long.parseLong(fields[1],16);
                    String code=cache.get(op);
                    if(code==null){
                        try{code=HexFormat.of().formatHex(encode(asm,space,pc,op));}
                        catch(Exception e){
                            if(errors++<6)println("Error "+s+" "+e.toString());
                            code="?";
                        }
                        if(!op.matches("^(SB|B|BANZ|.*J.*|ACALL|BF|SBF|BACC|LOOP|RPTB|MBCNDD|MCCNDD) .*"))cache.put(op,code);
                    }
                    out.println(fields[0]+" "+code);
                    count++;
                }
                if(out.checkError())throw new IOException();
            }
            println("RESULT "+n+" "+count+" instructions "+errors+" errors");
        }
    }
}
