# Radar Tracker

System śledzenia pozycji osób w pomieszczeniu jednym radarem mmWave, z podglądem na żywo na planie pokoju.

## Język

**Radar**:
Fizyczne urządzenie (moduł radarowy + mikrokontroler) wysyłające pozycje wykrytych celów. Jest przenośne: może być przeniesione do innego pomieszczenia.
_Unikaj_: czujnik, sensor, urządzenie (gdy chodzi o ten konkretny sprzęt)

**Plan**:
Zapisany rysunek jednego pomieszczenia (obrys ścian w metrach), tworzony i edytowany przez użytkownika. Plany istnieją niezależnie od radaru.
_Unikaj_: mapa, pokój (jako obiekt w aplikacji), layout

**Aktywny plan**:
Plan wybrany przez użytkownika jako ten, w którym radar stoi teraz. W danej chwili co najwyżej jeden.
_Unikaj_: bieżący plan, domyślny plan

**Obrys**:
Kształt pomieszczenia na Planie, złożony z jednego lub kilku prostokątów (suma), np. pokój w kształcie L to dwa prostokąty.
_Unikaj_: ściany, wielokąt, kontur

**Mebel**:
Prostokąt z nazwą umieszczony na Planie jako tło wizualne. Nie wpływa na śledzenie.
_Unikaj_: obiekt, przeszkoda

## Śledzenie i kalibracja

**Cel**:
Pojedyncze wykrycie zgłoszone przez Radar (maks. 3 naraz), z pozycją X/Y w układzie radaru. Cel nie musi być osobą.
_Unikaj_: target, osoba (gdy chodzi o surowe wykrycie)

**Duch**:
Cel, który nie odpowiada żadnej osobie, np. odbicie od ściany lub metalu.
_Unikaj_: fałszywy cel, szum

**Kalibracja**:
Zapisane dopasowanie układu radaru do Planu (położenie i obrót Radaru na Planie) wraz z błędem dopasowania. Należy do Planu, jedna aktualna na Plan.
_Unikaj_: parowanie, sparowanie, transformacja

**Punkt kontrolny**:
Miejsce, w którym właściciel stoi podczas Kalibracji i które zaznacza na Planie, by porównać je z Celem.
_Unikaj_: punkt kalibracyjny, punkt referencyjny

**Maska**:
Obszar Obrysu (z małym marginesem); Cele poza nim są odrzucane jako Duchy.
_Unikaj_: filtr, strefa

## Dane

**Podgląd na żywo**:
Strumień pozycji Celów pokazywany w aplikacji, gdy jest otwarta. Nie jest zapisywany.
_Unikaj_: live, stream

**Sesja podglądu**:
Okres, w którym aplikacja ogląda Podgląd na żywo; ma własną, losową nazwę kanału i wygasa, gdy aplikacja przestaje ją podtrzymywać.
_Unikaj_: kanał, tunel, połączenie

**Historia ruchu**:
Zapisane pozycje Celów (co ok. 0,5-1 s) z okresów, w których Radar coś wykrywał.
_Unikaj_: logi, pomiary

**Sygnał życia**:
Okresowa wiadomość od Radaru potwierdzająca, że działa, wysyłana także wtedy, gdy nic nie wykrywa.
_Unikaj_: heartbeat, ping

**Nagranie**:
Ciągły fragment Historii ruchu bez dłuższej przerwy w wykrywaniu, odtwarzany w aplikacji jak animacja.
_Unikaj_: sesja, klip, wideo

**Kod dostępu**:
Stały sekret, który właściciel wpisuje w aplikacji raz; jedyna forma uwierzytelnienia właściciela.
_Unikaj_: hasło, login, token

**Kod radaru**:
Stały sekret wgrany w firmware, którym Radar uwierzytelnia się przy wysyłaniu danych.
_Unikaj_: klucz urządzenia, API key

## Obecność i powiadomienia

**Tryb poza domem**:
Stan ustawiany ręcznie przez właściciela, oznaczający, że nikogo nie powinno być w pomieszczeniu z radarem.
_Unikaj_: OUT, tryb alarmowy, nieobecność

**Alert obecności**:
Powiadomienie wysyłane właścicielowi, gdy w Trybie poza domem radar wykrywa osobę. Powtarzane co kilka minut, dopóki wykrycie trwa.
_Unikaj_: alarm, intruz

**Potwierdzenie „to ja”**:
Odpowiedź właściciela na Alert obecności, która kończy Tryb poza domem.
_Unikaj_: fast reply, wyciszenie
