# Quante persone scaricano 'Nduja

Dalla 0.8.3 ogni release ha l'allegato `nduja_dashboard.zip` e HACS (`hacs.json`: `zip_release`) scarica solo quello:
ogni installazione e ogni aggiornamento fanno salire il contatore dei download di quella release.
Le visite e le copie del repository che mostra GitHub contano anche le nostre sessioni; i download degli zip no.

Download di ogni release (le release prima della 0.8.3 non hanno lo zip e segnano 0):

```bash
gh api "repos/gionny781/nduja-dashboard/releases?per_page=100" --paginate --jq '.[] | "\(.tag_name) \([.assets[].download_count]|add // 0)"'
```

Il totale:

```bash
gh api "repos/gionny781/nduja-dashboard/releases?per_page=100" --paginate --jq '[.[].assets[].download_count] | add // 0'
```

Un aggiornamento conta come un download: il numero di una release dice quante case l'hanno installata o aggiornata a quella versione,
non quante persone diverse usano la plancia.
