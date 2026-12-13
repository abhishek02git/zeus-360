#!/usr/bin/env bash
# API smoke test: GET each main endpoint as several roles; prints status codes.
B=http://localhost:4360/api/v1
EPS="/home /executive /kpis?metrics=otif,spend /supply-chain /orders /shipments /stock /forecast /catalogue/zones /products /products/CK-CUP-12 /samples /favourites /manufacturing /sites /audits /batches /testing/overview /testing/matrix /tests /complaints /complaints/overview /compliance/overview /regulations /regulations/ppwr /compliance/matrix /epr/schemes /reg-updates /sustainability/overview /sustainability/products /initiatives /commercial/overview /prices /agreements /savings /price-notices /npd /reports /documents/overview /documents /documents/alerts /enquiries /notifications /search?q=cup /profile /help /admin/users /admin/audit-log /reference"
for u in clara.kelly@circlek.example aoife.byrne@circlek.example sanna.lind@circlek.example conor.walsh@zeus.example; do
  T=$(curl -s -X POST $B/auth/login -H 'content-type: application/json' -d "{\"email\":\"$u\",\"password\":\"Zeus360-Demo!\"}" | node -pe "JSON.parse(require('fs').readFileSync(0)).accessToken")
  line="$u:"; for e in $EPS; do c=$(curl -s -o /dev/null -w "%{http_code}" "$B$e" -H "authorization: Bearer $T"); [ "$c" != 200 ] && line="$line $e=$c"; done
  echo "$line"
done
