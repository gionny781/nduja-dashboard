# Notifiche dell'app «Nduja Casa» ad app chiusa — parte Home Assistant (da numerare)

Stato: l'app è pronta (repo privato nduja-app: App/Push.swift, ponte in relay/). Manca la parte dell'integrazione, da fare quando l'account Apple Developer è attivo e il ponte è su Netlify.

## Cosa fa l'app
- All'avvio chiede ad Apple il token delle notifiche e lo manda a Home Assistant: `POST /api/nduja_dashboard/app_token`
  con `{token, nome, modello, app, versione, ambiente}` (utente normale, non solo amministratore).
- Tocco sulla notifica: apre la pagina indicata in `pagina` (home, telecamere, energia, …).

## Cosa deve fare l'integrazione (Python)
1. **Vista HTTP** `/api/nduja_dashboard/app_token` (HomeAssistantView, requires_auth): salva i telefoni nello storage di 'Nduja
   (token, nome, utente HA che l'ha registrato, ultima volta visto). Stesso token = aggiorna, niente doppioni.
2. **Un'entità notify per telefono** (`notify.nduja_<nome>`), così la usano anche le automazioni di chiunque, e il servizio
   `nduja_dashboard.notifica_app` con `titolo`, `testo`, `pagina`, `critico` e destinatari (tutti / persone / telefoni).
3. **Invio**: POST JSON al ponte (`https://<sito>.netlify.app/invia`, costante in const.py) con il token. Risposta 410 = app
   tolta dal telefono → dimentica il token.
4. **Avvisi della plancia anche ad app chiusa** (secondo passo): oggi gli avvisi li calcola la plancia nel browser
   (js/avvisi.js). Per mandarli ad app chiusa servono, lato Python, almeno i più utili: 🔔 citofono che suona,
   🚪 garage/cancello aperto da X minuti, 🧺 lavatrice finita, 🌧️ pioggia con finestre aperte, 📦 pacchi, 🔋 pile scariche.
   Scelte in ⚙️ Impostazioni → «Notifiche sull'iPhone» (quali, a chi, ore di silenzio).
5. **Plancia**: in ⚙️ l'elenco dei telefoni con l'app, «Manda una prova», e togli telefono.

## Prove
- Mock del ponte (server locale che risponde 200/410) e prova della vista con un token finto.
- Niente token, nomi o dati veri nel codice pubblico.
