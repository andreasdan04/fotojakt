# Foto Jakt v57: varsler på iPhone

## Uten Ørjans app, allerede i webappen
1. På iPhone/iPad med iOS/iPadOS 16.4 eller nyere: Åpne foto-jakt.no i Safari, velg **Del → Legg til på Hjem-skjerm**, og åpne Foto Jakt fra ikonet.
2. Logg inn og gå til **Profil → Innstillinger → App og varsler → Denne enheten → Slå på pushvarsler**. Godkjenn iOS-forespørselen. Velg **Send et testvarsel**, også med skjermen låst.
3. Når nytt varsel er bekreftet: **Profil → Innstillinger → Personvern → Enheter med pushvarsler → Fjern** på den gamle Expo-enheten. Ikke slå av varslingsvalget for hele kontoen. Deaktiver varsler i den gamle appen for å hindre at den registrerer seg igjen. Det er ikke nødvendig å fjerne andre aktive enheter.

Dette er Web Push fra hjemskjermappen. Apple krever at brukeren trykker på en knapp før tillatelse kan etterspørres. [WebKit: Web Push for webapper på iOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

## Fra en egen app i TestFlight eller App Store
1. Finn native-repoet, hvilken Apple Developer/App Store Connect-gruppe som eier eksisterende bundle-ID, og hvilket EAS-prosjekt det er koblet til. Sjekk om den eksisterende ID-en og appoppføringen skal beholdes, før det lages en eventuell ny ID. Kopier aldri noen andres signeringsnøkler eller tokens.
2. Lag en egen signert Foto Jakt-build med eget navn, ikon, ios.bundleIdentifier, aps-environment og kontroll over APNs-oppsettet. EAS/Expo kan fortsatt brukes til bygg og transport uten at avsendernavnet på iPhone er Expo. Nyere Expo Go har ikke fjern-push; bruk egen build. [Expo: Oppsett av varsler](https://docs.expo.dev/push-notifications/push-notifications-setup/) · [Expo: feilsøking](https://docs.expo.dev/push-notifications/faq/).
3. Etter samtykke: hent token for det nye EAS-prosjektet med getExpoPushTokenAsync({projectId}), og registrer det mot eksisterende autentiserte POST /api/push, {action:'subscribe-native',token}. Registrer endrede tokens, og avregistrer akkurat denne enheten ved utlogging/avslått samtykke. Behold gamle tokens inntil erstatningsenheten er verifisert og brukeren velger fjerning; ikke migrer tokens ved å kopiere dem. Varsler avskrudd i iOS kan ikke omgås.
4. Test på fysisk iPhone via TestFlight: låseskjerm viser Foto Jakt-navn og ikon, generiske forhåndsvisninger som standard, trykk åpner rett skjerm, avslag/avregistrering stopper sending, og gammel app gir ikke dobbelt varsel. Kontroller Expo-receipts; en akseptert ticket bekrefter ikke levering. [Expo: tickets og receipts](https://docs.expo.dev/push-notifications/sending-notifications/).
5. Hvis produktet også skal være helt uavhengig av Expo som transport, bruk APNs direkte med native device tokens og eget serveroppsett (riktig Apple-team, bundle-ID, produksjons-/sandboxmiljø og beskyttet nøkkel). Dette er en separat backend-endring, ikke nødvendig for at iPhone skal vise Foto Jakt. [Expo: direkte APNs](https://docs.expo.dev/push-notifications/sending-notifications-custom/).

Kun backend/web-kilden og lokale syntetiske tester er tilgjengelige her. Ingen native-build, eierskapsoverføring, reelle testvarsler eller faktisk levering på fysisk iPhone er verifisert av dette arbeidet.
