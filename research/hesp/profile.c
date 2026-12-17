/* Offline reconstruction of the E403 decision in two HESP applications.
 * The vectors describe register decisions only. No transport or hardware I/O.
 */
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include "../../src/settings/settings.h"

enum { PROFILE = 0xe403, RELATED = 0xe20f };

/* 8.33.110, C28x word 0x9253E. This is the only 833 handler modeled here.
 * Unlike 832, a changed profile emits just one notification. */
static WriteResult select_833(uint16_t prior, uint16_t requested, unsigned depth) {
    WriteResult result = {0};
    if (requested >= 27) {
        result.status = 3;
    } else if (depth > 10) {
        result.status = 4;
    } else if (prior != requested) {
        result.changes = 1;
        result.key[0] = PROFILE;
        result.value[0] = requested;
    }
    return result;
}

static WriteResult select_832(uint16_t prior, uint16_t requested, unsigned depth, int related) {
    static Settings state;
    state.variant = 2;
    state.reg[PROFILE] = prior;
    state.reg[RELATED] = related;
    state.head = state.count = depth;
    return settings_write(&state, PROFILE, requested);
}

static const char *describe(WriteResult r) {
    if (r.status == 3) return "out of range";
    if (r.status == 4) return "queue busy";
    if (r.status != 0) return "unknown";
    if (r.changes == 0) return "unchanged";
    return r.changes == 2 ? "E403 + E20F" : "E403 only";
}

static void emit(WriteResult r) {
    printf(",%d,%u,%u,%u,%u,%u", r.status, r.changes,
           (unsigned)r.key[0], (unsigned)r.value[0],
           (unsigned)r.key[1], (unsigned)r.value[1]);
}

int main(int argc, char **argv) {
    const int vectors = argc == 2 && strcmp(argv[1], "--vectors") == 0;
    if (argc > 1 && !vectors) return 2;
    if (!vectors) {
        puts("HESP  /  E403 grid profile selection  /  C reconstruction");
        puts("Prior   Request   Pending   8.32.121         8.33.110");
        const unsigned cases[][3] = {{0,9,10},{9,9,10},{0,24,0},{0,26,0},{0,27,0},{0,24,11}};
        for (unsigned i=0; i<sizeof cases / sizeof cases[0]; ++i) {
            unsigned old=cases[i][0], value=cases[i][1], depth=cases[i][2];
            printf("%5u %9u %9u   %-16s %s\n",old,value,depth,
                   describe(select_832(old,value,depth,0)),describe(select_833(old,value,depth)));
        }
        return 0;
    }

    /* Each line holds the four inputs, then six result fields per build.
       Exercise changes, repeated values and both orders of rejection. */
    const uint16_t extra[] = {255,256,265,65535};
    const unsigned depths[] = {0,10,11};
    for (unsigned i=0; i<33; ++i) {
        const uint16_t value=i<=28 ? i : extra[i-29];
        for (unsigned j=0; j<3; ++j) {
            for (unsigned old=0; old<=9; old+=9) {
                for (unsigned related=0; related<=1; ++related) {
                    printf("%u,%u,%u,%u",old,(unsigned)value,depths[j],related);
                    emit(select_832(old,value,depths[j],related));
                    emit(select_833(old,value,depths[j]));
                    putchar('\n');
                }
            }
        }
    }
    return 0;
}
