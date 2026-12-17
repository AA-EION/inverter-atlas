#include "Study.h"
#include "../settings/settings.h"
#include <string.h>

/* Called on the main thread only. Never reuse state between experiments. */
StudyResult atlas_decide(int release, uint16_t key, uint16_t prior, uint16_t value,
                         uint16_t pending, uint16_t power, uint16_t restart,
                         uint16_t floor, uint16_t bms, uint16_t variant) {
    static Settings s;
    StudyResult out = {.status = -1, .after = prior, .pending = pending};
    if (pending > 1024 || (variant != 2 && variant != 4)) return out;
    WriteResult r;
    if (release == 833 && key == 0xe403 && variant == 2) {
        r = profile_833(prior, value, pending);
        out.after = r.changes ? value : prior;
        out.pending = pending + r.changes;
    } else if (release == 832) {
        memset(&s, 0, sizeof s);
        s.variant = variant;
        s.head = pending % 1024;
        s.count = pending;
        s.power = power;
        s.hardware = 1;
        s.nominal = 2300;
        s.current_limit = 800;
        s.auxiliary_limit = 1000;
        s.charge_limit = 1200;
        s.secondary_limit = 600;
        s.reg[0xe215] = bms;
        s.reg[0xe01f] = floor;
        s.reg[0xe020] = restart;
        s.reg[key] = prior;
        r = settings_write(&s, key, value);
        out.after = s.reg[key];
        out.pending = s.count;
    } else {
        return out;
    }
    out.status = r.status;
    out.changes = r.changes;
    out.key1 = r.key[0]; out.value1 = r.value[0];
    out.key2 = r.key[1]; out.value2 = r.value[1];
    return out;
}
