#ifndef RECOVERED_SETTINGS_H
#define RECOVERED_SETTINGS_H
#include <stdint.h>
/* Independent C translation for sub_92007 and selected secondary handlers.
   Values are raw register words. This is offline analysis, not device IO. */
typedef struct {
    uint16_t reg[65536];
    uint16_t variant, busy, state, flags, hardware, parallel, frequency_lock;
    uint16_t remote, override_bits, secondary_limit;
    float power, nominal, current_limit, auxiliary_limit, charge_limit;
    uint16_t pending[1024], head, count;
} Settings;
typedef struct {
    int status; /* -1 outside translation, otherwise firmware status */
    unsigned changes;
    uint16_t key[2], value[2]; /* in notification order, including repeated IDs */
} WriteResult;
WriteResult settings_write(Settings *s, uint16_t key, uint16_t value);
uint32_t settings_location(uint16_t key);
uint32_t grid_parameter_location(uint16_t key);
int settings_pop(Settings *s,uint16_t *id);
uint16_t storage_index(uint16_t key);
WriteResult profile_833(uint16_t prior, uint16_t requested, unsigned depth);
#endif
