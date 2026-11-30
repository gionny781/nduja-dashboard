# 'Nduja nell'elenco ufficiale del Marketplace (HACS default)

Preparato il 30 novembre 2026, dopo l'uscita della 0.8.0. Oggi 'Nduja si installa con «Aggiungi da link» (repository personalizzato);
per comparire nella ricerca del Marketplace di tutti serve una pull request a [hacs/default](https://github.com/hacs/default).
**La apre Giovanni dal suo account `gionny781`** (non da un'organizzazione). Nessuno la apre al posto suo.

## 1. Cosa aggiungere
File `integration` del ramo **`master`** di hacs/default. È un elenco tra parentesi quadre, una voce per riga tra virgolette
con la virgola in fondo, **in ordine alfabetico** senza badare a maiuscole e minuscole (prima il proprietario, poi il nome del repository).
La riga da aggiungere:

```
  "gionny781/nduja-dashboard",
```

Il posto (controllato il 30 novembre 2026): subito dopo `"GimpArm/schellenberg_usb",` e prima di `"giorgioparri/ha-ilmeteo",`.
L'elenco cambia ogni giorno: al momento di modificarlo, cerca `gim` e `gio` e mettila dove cade in ordine alfabetico.

## 2. Il modello della pull request
Il modello di hacs/default ha due parti. **Non chiedere revisioni a nessuno** (la PR verrebbe chiusa) e non aprirla finché tutte le caselle non sono vere.

**Checklist** (tutte da spuntare):
- [x] ho letto la guida per pubblicare (https://hacs.xyz/docs/publish/start);
- [x] il repository ha l'azione HACS: workflow «Validate», job `hacs`;
- [x] (solo integrazioni) il repository ha l'azione hassfest: workflow «Validate», job `hassfest`;
- [x] le azioni passano **senza controlli disattivati** (`.github/workflows/validate.yml` non usa `ignore`);
- [x] nella sezione «Links» c'è il link all'esecuzione dell'azione;
- [x] è stata creata una release nuova dopo che le azioni di controllo sono passate (vedi la nota sotto).

**Links**:
- Link to current release: https://github.com/gionny781/nduja-dashboard/releases/tag/v0.8.0
- Link to successful HACS action (without the `ignore` key): https://github.com/gionny781/nduja-dashboard/actions/runs/46375916845/job/141703267533
- Link to successful hassfest action (if integration): https://github.com/gionny781/nduja-dashboard/actions/runs/46375916845/job/141703267835

> Nota: la release `v0.8.0` e il controllo «Validate» sono partiti insieme sullo stesso commit (`6d61bfe`), e il controllo è verde.
> Se vuoi seguire il modello alla lettera («release creata dopo che le azioni sono passate»), aspetta la prossima versione (0.8.1):
> il controllo «Validate» del commit prima della release sarà già verde, e nei Links metti quella release e quei due job.

Requisiti già verificati il 25 novembre e ancora veri: repository pubblico, descrizione, issue attive, topic, licenza MIT,
`hacs.json` con il nome, logo in `custom_components/nduja_dashboard/brand/`, dominio `nduja_dashboard` senza conflitti con Home Assistant.

## 3. I passi per Giovanni
1. Accedi a GitHub come **gionny781** e apri https://github.com/hacs/default.
2. **Fork** (in alto a destra) → crea il fork sul tuo account.
3. Nel fork crea un **ramo nuovo da `master`** (per esempio `aggiungi-nduja-dashboard`).
4. Nel ramo nuovo apri il file `integration` → ✏️ e aggiungi la riga `  "gionny781/nduja-dashboard",` al suo posto in ordine alfabetico (sezione 1). Niente altre modifiche, nessuna riga vuota in più.
5. **Commit** sul ramo nuovo (messaggio, per esempio: `Add gionny781/nduja-dashboard`).
6. **Compare & pull request** verso `hacs/default`, ramo `master`. Titolo semplice, per esempio `Add gionny781/nduja-dashboard`.
7. Nel testo compila il modello (sezione 2): spunta le caselle con `[x]` e incolla i tre link.
8. Apri la PR **normale, non in bozza**. Non chiedere revisioni: i controlli automatici di HACS partono da soli; se uno fallisce, la PR lo dice.
9. Poi si aspetta: le PR in coda sono tante (oltre mille aperte), può volerci del tempo.
