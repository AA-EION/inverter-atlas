#include "settings.h"
#include <stdbool.h>
#include <stdlib.h>

/* AD5DC passes the key only, not the value, to A4CB2. At capacity the
   mode-2 queue replaces its last slot. The caller ignores the queue status. */
static void notify(Settings *s, WriteResult *out, uint16_t k, uint16_t v) {
    s->reg[k]=v;
    unsigned i=out->changes++;
    out->key[i]=k;
    out->value[i]=v;
    if(s->count<1024) {
        s->pending[s->head]=k;
        s->head=(s->head+1)%1024;
        ++s->count;
    } else s->pending[(s->head+1023)%1024]=k;
}

/* ROM limits use 2 - (RAM[104C7] >> 1). Only the two paired columns
   seen at the lookup sites are covered. No physical board is assumed. */
WriteResult settings_write(Settings *s, uint16_t k, uint16_t v) {
    WriteResult out={0};
    const uint16_t *r=s->reg;
    const uint16_t old=r[k];
    const bool column_one=(s->variant>>1)==1;
    const bool bms=r[0xe215]!=0;
    const bool restricted=bms && (s->flags&1);
    if ((s->variant>>1)!=2 && !column_one) goto unknown;
    switch(k) {
    case 0xe204: case 0xe20f: case 0xe20c: case 0xe20d: case 0xe20e:
    case 0xe210: case 0xe211: case 0xe212: case 0xe214: case 0xe038:
    case 0xe03a: case 0xe02c: case 0xe033:
        if(v>1) goto reject;
        break;
    case 0xe209:
        if((v!=5000 && v!=6000) || (s->frequency_lock&0xc00)) goto same_only;
        break;
    case 0xe20b:
        if(v>1 || s->state==2 || r[0xe037]) goto same_only;
        break;
    case 0xe207:
        if(v>1) goto reject;
        if(old!=v && s->busy) out.status=8;
        if(s->busy) return out;
        break;
    case 0xe200:
        if(v==0 || v>254 || ((s->parallel&1) && s->busy)) goto same_only;
        if(r[0xe201] && v>6) goto reject;
        break;
    case 0xe206: case 0xdf0d:
        if(r[0xe004]>2 || v>1) goto reject;
        break;
    case 0xe025: case 0xe039:
        if(v>2) goto reject;
        break;
    case 0xe037:
        if(v<1 || v>4) goto reject;
        /* 925C6 also mirrors the value into a separate RAM word. */
        notify(s,&out,k,v);
        return out;
    case 0xe42a:
        if(v>3) goto reject;
        break;
    case 0xe42b:
        if(v>5000) goto reject;
        break;
    case 0xe42c: {
        /* 92044 uses signed GT on the low half after ABS ACC. */
        int32_t signed_v=v<32768?v:(int32_t)v-65536;
        int magnitude=abs(signed_v);
        if(magnitude>500 && magnitude<32768) goto reject;
        break;
    }
    case 0xe026: case 0xe027: case 0xe028: case 0xe029: case 0xe02a: case 0xe02b:
    case 0xe02d: case 0xe02e: case 0xe02f: case 0xe030: case 0xe031: case 0xe032:
        if((v>>8)>23 || (v&255)>59) goto reject;
        break;
    case 0xe403:
        if(v>=24) goto reject;
        if(s->count>10) {out.status=4;return out;}
        if(old!=v) {
            notify(s,&out,k,v);
            if(v==9) notify(s,&out,0xe20f,1);
        }
        return out;
    /* 921C2 through 922D2. Do the wraparound arithmetic as words. */
    case 0xe01f:
        if(!bms || !v || v>=100 || v>(uint16_t)(r[0xe020]-5)) goto same_only;
        break;
    case 0xe020:
        if(!bms || !v || v>100 || v<(uint16_t)(r[0xe01f]+5)) goto same_only;
        break;
    case 0xe00f:
        if(!bms || v>=81 || v>(uint16_t)(r[0xe01e]-1)) goto same_only;
        break;
    case 0xe01d:
        if(!bms || v>=101 || v<(uint16_t)(r[0xe00f]+5)) goto same_only;
        break;
    case 0xe01e:
        if(!bms || v>=96 || v<(uint16_t)(r[0xe00f]+1)) goto same_only;
        break;
    case 0xe01c:
        if(v<20 || v>=110) goto reject;
        break;
    case 0xe01b:
        if(v<100 || v>=(column_one?136:131) || v>=r[0xe022]) goto reject;
        break;
    case 0xe022:
        if(v<120 || v>=(column_one?161:151) || v<=r[0xe00b] || v<=r[0xe01b]) goto reject;
        break;
    case 0xe007:
        if(v<120 || v>=(column_one?159:149) || restricted) goto same_only;
        break;
    case 0xe009:
        if(v<120 || v>=(column_one?159:147) || restricted) goto same_only;
        break;
    case 0xe00a:
        if(v<r[0xe00c] || v>=r[0xe009]) goto reject;
        break;
    case 0xe00b:
        if(v<110 || v>=290) goto reject;
        if(v!=old && v>=r[0xe022]) notify(s,&out,0xe022,v+1);
        break;
    case 0xe00c:
        if(v<100 || v>=(column_one?141:131)) goto same_only;
        break;
    case 0xe00d:
        if(v<100 || v>=(column_one?141:126)) goto same_only;
        if(v!=old && v<=r[0xe00e]) notify(s,&out,0xe00e,v-5);
        break;
    case 0xe00e:
        if(v<91 || v>=(column_one?137:126) || (uint16_t)(r[0xe004]-1)<3 || v>=r[0xe00d]) goto reject;
        if(old!=v)notify(s,&out,k,v);
        if(v+5>r[0xe00d])notify(s,&out,k,r[0xe00d]-5);
        return out;
    case 0xe010:
        if(v<5 || v>=55) goto same_only;
        break;
    case 0xe011: case 0xe023:
        if(v<5 || v>=905) goto reject;
        break;
    case 0xe012: /* 92A45/92A49 jump directly to success outside the range */
        if(v<10 || v>=910)return out;
        if(v==old)goto reject;
        break;
    case 0xe013:
        if(v>=31)goto reject;
        break;
    case 0xe215:
        if(v>=3)goto reject;
        if(old!=v && v==2)notify(s,&out,0xe21b,18);
        break;
    case 0xe21b:
        if(v>=110 || (r[0xe215]==2 && (v<16 || (v>=24 && v<100))) ||
           (r[0xe215]==1 && v>=16 && v<100)) goto reject;
        break;
    case 0xe205:
        if(v>s->current_limit)goto reject;
        break;
    case 0xe220:
        if(v>s->auxiliary_limit)goto reject;
        break;
    case 0xe208:
        if(s->busy==2 && r[0xe201])goto same_only;
        if(s->nominal==2300) {
            if(v!=2400 && v!=2300 && v!=2200 && v!=2080 && v!=2000)goto reject;
        } else if(s->nominal==1200) {
            if(v!=1000 && v!=1050 && v!=1100 && v!=1150 && v!=1200 && v!=1270)goto reject;
        } else return out;
        break;
    case 0xe21e:
        if(s->busy)goto same_only;
        if(s->hardware==2){
            if(v==old)return out;
            notify(s,&out,k,v);
            if(v<=2 && r[0xe208]!=(v?1200:1150))notify(s,&out,0xe208,v?1200:1150);
            return out;
        }
        if(v>2 || (s->nominal==2300 && v==2))goto reject;
        break;
    case 0xe20a:
        if(!(v<=s->charge_limit && ((s->override_bits&512)||!r[0xe025]||!bms)) &&
           !(v<=s->secondary_limit && ((s->remote&8)||(s->flags&4))))goto same_only;
        break;
    /* A5EE1 fallback, after AD2A6 returns FFFF for no grid descriptor. */
    case 0xe400: case 0xe260:
        if(v>s->power)goto reject;
        break;
    case 0xe21d:
        if(v>60000)goto reject;
        break;
    case 0xe021:
        if(v>(s->power==12000?2700:2300))goto reject;
        break;
    case 0xe221:
        if(v>20000)goto reject;
        break;
    case 0xe224:
        if(!v || v>7)goto reject;
        break;
    case 0xe225:
        if(v>127)goto reject;
        break;
    case 0xe051: if(v>(uint16_t)(r[0xe053]-5))goto reject;break;
    case 0xe052: if(v>(uint16_t)(r[0xe054]-10))goto reject;break;
    case 0xe053: if(v<(uint16_t)(r[0xe051]+5))goto reject;break;
    case 0xe054: if(v<(uint16_t)(r[0xe052]+10))goto reject;break;
    default: goto unknown;
    }
    if(old!=v)notify(s,&out,k,v);
    return out;
same_only:
    if(old==v)return out;
reject:
    out.status=3;
    return out;
unknown:
    out.status=-1;
    return out;
}

/* A7EC3. Input is a protocol register. Output is a C28x word address.
   A zero return is an unrecognized range, not a readable memory cell. */
uint32_t settings_location(uint16_t key) {
    static const struct {uint16_t start,last,base;} map[]={
        {0x000a,0x005d,0xc900},{0x0100,0x011b,0xc954},{0x0200,0x0259,0xc970},
        {0xdf00,0xdf0d,0xc9ca},{0xdf20,0xdf77,0xc9d8},{0xe000,0xe05f,0xca30},
        {0xe100,0xe169,0xca90},{0xe200,0xe261,0xcafa},{0xe400,0xe465,0xcb5c},
        {0xf000,0xf061,0xcbc2},{0xf800,0xfa11,0xcc24},{0x9d3b,0x9f4c,0xf77b}
    };
    for(unsigned i=0;i<sizeof(map)/sizeof(*map);i++)
        if(key>=map[i].start && key<=map[i].last)
            return (uint32_t)map[i].base+(key-map[i].start);
    return 0;
}
/* AD773 takes a grid parameter ID, not a public protocol register. */
uint32_t grid_parameter_location(uint16_t key) {
    return key<0x9c40?0:0xf680u+(key-0x9c40);
}
/* A4D84 with stride one, as used for the 10774 notification queue. */
int settings_pop(Settings *s,uint16_t *id) {
    if (!s->count) return 2;
    *id=s->pending[(s->head+1024-s->count)%1024];
    --s->count;
    return 0;
}

/* AA0E4. Logical slot mapping used by ABBE3 and ABC63.
   An index alone does not mean a setting is writable or is saved. */
uint16_t storage_index(uint16_t key) {
    if(key==0xdf02)return 0;
    if(key==0x14)return 1;
    if(key==0x0a)return 24;
    if(key>=0x1e && key<0x20)return key-8;
    if(key>=0x35 && key<0x49)return key-0x33;
    if(key>=0x49 && key<0x5d)return key-0x15;
    if(key>=0x100 && key<=0x11b)return key-0xcc;
    if(key>=0x200 && key<=0x259)return key-0x180;
    if(key>=0x9d3b && key<=0x9f4c)return key-0x8fbb;
    if(key>=0xdf20 && key<=0xe261)return key-0xdd20;
    if(key>=0xe400 && key<=0xe465)return key-0xdc00;
    if(key>=0xf000 && key<=0xf061)return key-0xe600;
    if(key>=0xf800 && key<=0xfa11)return key-0xed00;
    if(key>=0xfffe)return key-0xf000;
    return 0xffff;
}

/* 8.33.110, C28x word 0x9253E. This is the only 833 handler modeled here.
 * Unlike 832, a changed profile emits just one notification. */
WriteResult profile_833(uint16_t prior, uint16_t requested, unsigned depth) {
    WriteResult result = {0};
    if (requested >= 27) {
        result.status = 3;
    } else if (depth > 10) {
        result.status = 4;
    } else if (prior != requested) {
        result.changes = 1;
        result.key[0] = 0xe403;
        result.value[0] = requested;
    }
    return result;
}
