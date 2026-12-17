#include <stdio.h>
#include <string.h>
#include "../src/settings/settings.h"
/* Each row is a word vector from the isolated controller byte runner.
   Initialize the same state in the independent C translation, then compare
   return status, destination, ordered side effects and ring writes. */
static Settings s;
static int init(unsigned *pos, uint16_t *row){
    s.variant=row[(*pos)++];s.busy=row[(*pos)++];s.state=row[(*pos)++];
    s.flags=row[(*pos)++];s.hardware=row[(*pos)++];s.parallel=row[(*pos)++];
    s.frequency_lock=row[(*pos)++];s.remote=row[(*pos)++];
    s.override_bits=row[(*pos)++];s.secondary_limit=row[(*pos)++];
    s.power=row[(*pos)++];s.nominal=row[(*pos)++];s.current_limit=row[(*pos)++];
    s.auxiliary_limit=row[(*pos)++];s.charge_limit=row[(*pos)++];
    s.count=row[(*pos)++];s.head=s.count%1024;
    unsigned n=row[(*pos)++];
    if(n>40||s.count>1024)return 0;
    for(unsigned i=0;i<n;i++){s.reg[row[*pos]]=row[*pos+1];*pos+=2;}
    return 1;
}
int main(int argc,char **argv){
    if(argc!=2)return 2;
    FILE *fp=fopen(argv[1],"rb");
    if(!fp)return 2;
    uint16_t row[120],size;
    unsigned total=0,failed=0,mapped=0;
    for(unsigned i=0;i<65536;i++) {
        uint32_t addr[3];
        if(fread(addr,sizeof(*addr),3,fp)!=3)return 2;
        if(addr[0]!=settings_location(i)||addr[1]!=grid_parameter_location(i)||addr[2]!=storage_index(i)){
            fprintf(stderr,"Address mismatch at %04X\n",i);
            return 1;
        }
        if(addr[0])mapped++;
    }
    printf("Compared RAM, grid and storage resolvers across all 65,536 inputs each. %u mapped protocol words.\n",mapped);
    while(fread(&size,2,1,fp)==1){
        if(size>120||size<29||fread(row,2,size,fp)!=size)return 2;
        unsigned pos=2,k=row[0],v=row[1];
        if(!init(&pos,row)||pos+10!=size)return 2;
        unsigned old=s.reg[k],initial=s.count;
        WriteResult r=settings_write(&s,k,v);
        uint16_t *exp=row+pos;
        int fail=r.status!=exp[0]||s.reg[k]!=exp[1]||s.count!=exp[2]||r.changes!=exp[3];
        for(unsigned i=0;i<r.changes;i++){
            if(r.key[i]!=exp[4+i*2]||r.value[i]!=exp[5+i*2]||s.reg[r.key[i]]!=exp[8+i])fail=1;
        }
        if(s.count>initial && s.pending[s.count-1]!=r.key[r.changes-1])fail=1;
        if(initial==0){
            uint16_t id;
            for(unsigned i=0;i<r.changes;i++)if(settings_pop(&s,&id)||id!=exp[4+i*2])fail=1;
            if(settings_pop(&s,&id)!=2)fail=1;
        }
        if(fail && failed++<12)
            fprintf(stderr,"FAIL #%u %04X %u -> %u, variant %u, busy %u. C status/after/writes %d/%u/%u, bytes %u/%u/%u\n",total,k,old,v,s.variant,s.busy,r.status,s.reg[k],r.changes,exp[0],exp[1],exp[3]);
        total++;
    }
    if(ferror(fp)||!feof(fp))return 2;
    fclose(fp);
    printf("C versus controller instructions: %u comparisons, %u mismatches.\n",total,failed);
    return !total||failed?1:0;
}
