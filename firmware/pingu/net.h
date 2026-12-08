// Wi-Fi (lista sieci z secrets.h) i zegar NTP (UTC).
#pragma once
#include <stdint.h>

void netBegin();
void netLoop();            // wołać często; sam ponawia łączenie co 10 s
bool netConnected();
bool clockValid();         // true po pierwszej synchronizacji NTP
uint64_t epochMs();        // czas UTC w ms
int netRssi();
const char* netSsid();
