#ifndef ATLAS_STUDY_H
#define ATLAS_STUDY_H
#include <stdint.h>

typedef struct {
    int status;
    uint16_t after, pending, key1, value1, key2, value2;
    unsigned changes;
} StudyResult;

StudyResult atlas_decide(int release, uint16_t key, uint16_t prior, uint16_t value,
                         uint16_t pending, uint16_t power, uint16_t restart,
                         uint16_t floor, uint16_t bms, uint16_t variant);
#endif
