# Foto Jakt: bildelagring 2026-10-10.3

## Modell og behandlingsprotokoll

Ingen eksisterende konto migreres til ja. `settings.photo-retention:<user>` lagrer `mode` (`long-term`, `90-days`, ellers ubesvart), `recordedAt`, `revision`, `version`, samtykketeksten og `noticeSeen`. Tidligere `renewedAt` beholdes for ubesvart 180-dagersregel. `photo-consent:<user>:<uuid>` er en append-only hendelse per valg; API-et bruker innlogget identitet, Origin-kontroll og compare-and-swap på revisjon, aldri en bruker-ID fra klienten. Admin får ikke et API for å endre andres valg. Å se/lukke popupen gir ikke samtykke.

Samtykke til frivillig personlig bildebibliotek og fortsatt eksisterende målgruppe utover 90 dager: GDPR 6(1)(a), 7. Tjenesteavtale 6(1)(b): mottak av bilde, gjennomføring av jakt, avtalt bildevisning og brukervalgte sosiale funksjoner innen 90 dager. Arkiv etter konkurransen og sikkerhet/konkrete klager: 6(1)(f), med interesseavveining nedenfor. Samtykkedokumentasjon: 6(1)(c), jf. 7(1). Samtykke er ingen generell hjemmel for sensitive data eller avbildede tredjepersoner.

### Konkret interesseavveining for resultatarkivet

Formål: stabile og etterprøvbare plasseringer for alle deltakere, sesonghistorikk, merker og behandling av tvister. Å fjerne en innlevering flytter også andres plasseringer og poeng; derfor beholdes den minimale resultatraden. Bildet er ikke nødvendig for beregningen, og filnøkkelen tømmes ved sletting. Resultatraden inneholder eksisterende ID, bruker, jakt, innleveringstid, tidsbruk, gyldighet og nødvendig avgjørelsesinformasjon; bonusstatus bevares. Bilder, bildetekster og sosiale interaksjoner er utelatt fra dette grunnlaget. Ingen reklame, nye mottakere eller automatisk utvidelse av kontrolltilgang. Barn/ungdom: kallenavn, publikumskontroll, begrenset innsyn og særlig vekt på protest/slettingskrav. Resultater er personopplysninger, ikke anonyme data. Andreas må vurdere nødvendighet årlig og ved innsigelse, og anonymisere/fjerne personkobling når formålet opphører. Den årlige vurderingen er en driftsrutine, ikke en gjennomført automatisk vurdering.

Kontroll/klager: begrenset saksinnsyn og historikk på 6(1)(f). Bildevalget kan ikke overstyres i admin. Ingen generell legal-hold for bilder er implementert. Nødvendige avgjørelser og åpne klager bevares separat; avsluttede sakers fritekst må minimeres etter formål/frister. Operatøren vurderer konkrete rettslige krav særskilt. Bilder slettes selv om en sak er åpen; fremtidig særskilt bevissikring krever dokumentert grunnlag og ny teknisk avgrensning.

## Sletting og feil

90 dager regnes fra serverens `submitted`, ikke tidspunktet valget ble endret. Eldre bilder sperres for direkte levering også før den timebaserte jobben har nådd dem. Et bytte til 90 dager krever ferskt antall eldre bilder og revisjon. Første batch behandles straks. Resterende data ryddes i partier à 50 av eksisterende hourly Worker scheduled-handler (`17 * * * *`), uavhengig av aktive brukere og push. SQL-vilkåret kontrolleres på nytt i slettetransaksjonen for å beskytte et samtidig ja før sletting.

`erasePhotoMedia` beholder resultatraden med tom filnøkkel, gyldighet, tid og ferdig bonusstatus; fjerner bildetekst, kommentarer, reaksjoner og chatreferanser. Pågående bonusvurdering uten bilde fjernes. Nødvendige saks-/avgjørelsesdata følger egen livssyklus og rettighetsvurdering. `delete-own-photo` uten `retake` er bildesletting. Et uttrykkelig `retake:true` i en åpen jakt beholder tidligere konkurranseflyt (fjern forsøket og ta nytt fra original starttid). Administratorers eksplisitte sletting av hele jakter/sesonger er fortsatt en annen handling som fjerner konkurransen.

Filslettekøen skrives atomisk med metadataendringen. Worker skriver `privacy-erased/<sha256(file-key)>` i R2 før fysisk filsletting og fjerner køjobben først etter suksess. Markøren inneholder bare filnøkkel og slettetid. Mislykket R2-operasjon beholder køen og prøves igjen. Ingen uverifisert «alle backuper slettet»-bekreftelse vises. Ved fornyet ja kan allerede slettede medier ikke gjenopprettes.

Samlet sletting krever gyldig innlogget sesjon, personlig PIN med rate limit og `SLETT BILDER`. `photo-erase-all:<user>` angir serverens cutoff; nye bilder etter forespørselen omfattes ikke. Bildene er sperret mens batchene fullføres. Støtter også bearer-token og blokkerte kontoer via identitetsruten. Eier uten personlig sekssifret PIN bekrefter med sin eksisterende administratorinnlogging, inkludert TOTP der dette er aktivert. Ingen ny, svakere innloggingsmetode opprettes.

## Kopier, thumbnails og gjenoppretting

Gjennomgåtte koderuter lager ikke separate jaktbildethumbnails eller filkopier ved deling: profil, feed, favoritt og chat bruker samme R2-objekt via innloggede `private, no-store`-ruter. Alle jaktbilderuter sjekker filkø, utløp og R2-journal. Mottakernes skjermbilder/manuelle kopier kan ikke fjernslettes. Egen opplasting av en kopi som chatvedlegg er et eget objekt med chatfristen; konkrete krav om kopier må følges opp manuelt.

R2-journalen ligger utenfor D1 og sperrer levering etter D1-restore. Jobben går gjennom journalen i avgrensede partier og nullstiller gjenopprettede medierader/filer på nytt. Dette er testbart for en databasegjenoppretting med intakt journal. Det er IKKE en garanti ved tilbakerulling av både database og hele fillageret til før journalen fantes.

Før enhver faktisk restore: steng publikumstilgang, bevar dagens slettingsjournal, kø og uferdige forespørsler utenfor restore-settet, gjenopprett til isolert miljø, reapplicer journal/kø/valg, fullfør slettinger, kontroller bilde- og dataruter og åpne først etter verifisering. Ingen produksjonsrestore er utført i denne endringen. Leverandørens samlede backup-/loggfrist og håndtering av journal ved full objektgjenoppretting er ikke bekreftet. Dette må innhentes fra OpenAI/Sites; ikke bruk API-tjenestens 30-dagersfrist som påstand om Sites. Journalen skal ikke slettes før siste mulige restore-kopi er ute av omløp, og da skal behovet vurderes og journalen ryddes.

## Klientkontrakt (web/PWA/Expo)

GET `/api/privacy` og `/api/hunt.photoRetention` gir gjeldende status, antall, frist, `expiredCount`, `revision`, `noticeSeen`, registreringstid og tekstversjon. POST `/api/privacy`:

- `photo-notice-seen`: kvittering for én informasjonsvisning, ikke samtykke.
- `photo-retention`, `mode`, `version`, `expectedRevision`, `confirmExpiredCount`: uttrykkelig valg. Ved 409 hent og vis ny konsekvensoversikt før nytt forsøk.
- `delete-photo`, `id`, `confirm:true`: slett eget bilde, behold resultat.
- `delete-all-photos`, `pin`, `confirm:'SLETT BILDER'`: registrer cutoff og start batch. Vis registrert/avventer, ikke løfte om alle backupkopier.
- `GET /api/privacy?photos=1&before=<submitted>`: egne bilder for sletting (50 om gangen).

`photoDeleted` i innleverings-/own-data markerer tom bildereferanse. Behold resultatet, vis plassholder og ikke hent bilde/vis bonusbestilling. En gammel native-klient kan få 404 for slettede bilder og 409 på `renew-photos`. Web/PWA deler React-UI. En separat Expo-kodebase finnes ikke i denne Sites-koden: API-test dekker bearer-token, men native skjermene og fysisk iOS/Android må kobles til denne kontrakten og verifiseres i egen utgivelse.

## Kilder kontrollert

GDPR artikkel 5, 6, 7, 17, 21: https://eur-lex.europa.eu/eli/reg/2016/679/oj/eng/ og norsk tekst https://lovdata.no/nav/lov/2018-06-15-38/gdpr . Disse gir kravene, men sertifiserer ikke en konkret app. Databehandleravtaler, faktisk backupdrift, interesseavveining for aktuelle brukergrupper og løpende rettighetsbehandling må fortsatt følges av behandlingsansvarlig.

## Verifisert i denne leveransen

- TypeScript (`tsc --noEmit`) og produksjonsbygg: bestått.
- Worker/D1/R2-integrasjon: `photo-retention`, `privacy`, `reset-submission`, `chat-media`, `hunt-extras`, `delete-member`, `native-push`: bestått. Alle bruker syntetiske data; ingen produksjonsbilder ble slettet som test.
- `photo-erasure-retry`: feil ved journalskriving og fysisk sletting beholder køen, og vellykket nytt forsøk beholder gjenopprettingssperren.
- Samtidige valg med samme revisjon: kun ett lykkes. Falsk bruker-ID i forespørselen endrer ikke en annen konto. Gammelt versjonsvalg avvises. Kontoens godkjente bonus og resultatrad består etter bildesletting. Massesletting over 50 bilder blir fullført av scheduled-handler. Simulert D1/media-restore med bevart journal sperrer bildet og sletter det på nytt.
- Ferdig byggekonfigurasjon inneholder `17 * * * *`; den eksporterte scheduled-handleren er kjørt i Worker-testene. Leverandørens faktiske produksjonskjøringer må følges i eksisterende administrativ driftsstatus.
- Visuell nettleser-QA var ikke tilgjengelig (ingen støttet browser-kontroll). Responsivt web-/PWA-UI er implementert og bygget, men fysisk mobil, PC-nettleser og den separate Expo-appen er ikke visuelt eller manuelt verifisert. Expo bearer-token og push-regresjon er testet på backend. Leverandørens faktiske backup-restore og maksimumsfrister er ikke verifisert.
