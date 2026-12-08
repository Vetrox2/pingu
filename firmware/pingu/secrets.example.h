// Skopiuj ten plik jako secrets.h (jest w .gitignore) i uzupełnij.
#pragma once

// Lista sieci Wi-Fi, ESP połączy się z najsilniejszą dostępną.
#define WIFI_NETWORKS { \
  {"DomoweWiFi", "haslo-domowe"}, \
  {"HotspotTelefonu", "haslo-hotspotu"}, \
}

// Supabase -> Project Settings -> API
#define SUPABASE_URL "https://TWOJ-PROJEKT.supabase.co"
#define SUPABASE_PUBLISHABLE_KEY "sb_publishable_..."

// Ten sam ciąg co sekret RADAR_CODE w Edge Functions
#define RADAR_CODE "dlugi-losowy-kod-radaru"
