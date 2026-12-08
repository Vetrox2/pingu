// Skopiuj ten plik jako secrets.h (jest w .gitignore) i uzupełnij.
// Etap 1 (sam radar) nie używa tych wartości; będą potrzebne od Etapu 2.
#pragma once

// Lista sieci Wi-Fi, ESP połączy się z pierwszą dostępną.
#define WIFI_NETWORKS { \
  {"DomoweWiFi", "haslo-domowe"}, \
  {"HotspotTelefonu", "haslo-hotspotu"}, \
}

#define SUPABASE_URL "https://TWOJ-PROJEKT.supabase.co"
#define SUPABASE_PUBLISHABLE_KEY "sb_publishable_..."
#define RADAR_CODE "dlugi-losowy-kod-radaru"
