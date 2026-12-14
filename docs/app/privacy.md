# Nduja Casa — Privacy

*Ultimo aggiornamento: 14 dicembre 2026 · [English below](#english)*

**Nduja Casa** è l'app per iPhone e iPad della plancia 'Nduja per Home Assistant, sviluppata da Giovanni Arzente.

## In breve
L'app **non raccoglie, non vende e non condivide** nessun dato. Non ha pubblicità, statistiche d'uso, tracciamento o account propri. Parla solo con **il tuo Home Assistant**, all'indirizzo che scegli tu.

## Cosa resta sul tuo dispositivo
- L'indirizzo del tuo Home Assistant (in casa e fuori casa) e le preferenze dell'app.
- Il codice di accesso che Home Assistant rilascia dopo il login, salvato nel **Portachiavi** di iOS. La password non viene mai salvata dall'app.

Questi dati restano sul dispositivo e si cancellano eliminando l'app o con «Esci» nelle impostazioni.

## Con chi si collega
- **Solo con il tuo Home Assistant**, direttamente o tramite il servizio di accesso remoto che hai scelto tu (per esempio Nabu Casa). Lo sviluppatore non riceve niente.
- **Rete locale:** per trovare Home Assistant in casa l'app usa la ricerca sulla rete locale (Bonjour).
- **Face ID:** se lo attivi, il riconoscimento avviene sul dispositivo tramite iOS; l'app riceve solo «riuscito» o «non riuscito».
- **Notifiche:** gli avvisi arrivano dalla tua plancia e restano sul dispositivo.

## Minori
L'app non è rivolta ai minori e non raccoglie dati di nessuno.

## Contatti
Per domande: apri una segnalazione su <https://github.com/gionny781/nduja-dashboard/issues>.

---

## English

**Nduja Casa** is the iPhone and iPad app for the 'Nduja dashboard for Home Assistant, developed by Giovanni Arzente.

**In short:** the app **does not collect, sell or share** any data. No ads, analytics, tracking or accounts of its own. It talks only to **your Home Assistant**, at the address you choose.

- **Stored on your device:** your Home Assistant addresses, app preferences, and the access token Home Assistant issues after login (in the iOS **Keychain**). The app never stores your password. Deleting the app or tapping «Log out» removes them.
- **Connections:** only your Home Assistant, directly or through the remote access you chose (e.g. Nabu Casa). Nothing reaches the developer. Local network discovery (Bonjour) is used to find Home Assistant at home. Face ID, if enabled, runs on the device through iOS.
- **Children:** the app is not directed at children and collects no data from anyone.
- **Contact:** <https://github.com/gionny781/nduja-dashboard/issues>.
