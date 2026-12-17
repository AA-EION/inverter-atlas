#include <assert.h>
#include <stdio.h>
#include "../src/settings/settings.h"

static Settings s;
int main(void) {
    s.variant=2;
    s.power=6000;
    assert(settings_write(&s,0xe400,6001).status==3);
    assert(!s.count);
    assert(settings_write(&s,0xe400,3000).changes==1);
    assert(!settings_write(&s,0xe400,3000).changes);
    uint16_t id;
    assert(!settings_pop(&s,&id) && id==0xe400);
    assert(settings_pop(&s,&id)==2);
    s.reg[0xe215]=1;
    s.reg[0xe020]=55;
    assert(settings_write(&s,0xe01f,51).status==3);
    assert(settings_write(&s,0xe01f,50).changes==1);
    assert(settings_write(&s,0xe020,54).status==3);
    assert(settings_write(&s,0xe026,0x173b).status==0);
    assert(settings_write(&s,0xe026,0x173c).status==3);
    assert(settings_write(&s,0xffff,0).status==-1);
    s.count=11;
    assert(settings_write(&s,0xe403,1).status==4);
    unsigned count=0;
    for(unsigned k=0;k<65536;k++)count+=settings_location(k)!=0;
    assert(count==1864);
    puts("C99 decision, address and queue checks passed.");
}
