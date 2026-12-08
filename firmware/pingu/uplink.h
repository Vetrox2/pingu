// HTTPS do Supabase: Edge Function `device` i Realtime broadcast.
// Dwa osobne połączenia keep-alive, żeby podgląd na żywo nie czekał na zestawianie TLS.
#pragma once
#include <stddef.h>
#include "protocol.h"

struct HttpResult {
  int code = 0;          // kod HTTP albo ujemny kod błędu HTTPClient
  uint32_t elapsedMs = 0;
};

// POST /functions/v1/device/<route>; przy 2xx odczytuje Sesję podglądu do `live`.
HttpResult uplinkDevice(const char* route, const char* json, size_t len, LiveInfo& live);

// POST /realtime/v1/api/broadcast z ramką na żywo na kanał `topic`.
HttpResult uplinkBroadcast(const char* topic, const char* frameJson);
