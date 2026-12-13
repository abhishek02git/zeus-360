import { migrate } from './db.js';
import { createApp } from './app.js';

const applied = migrate();
if (applied.length) console.log('Applied migrations:', applied.join(', '));

const port = Number(process.env.PORT || 4360);
const app = await createApp();
app.listen(port, () => console.log(`Zeus 360 API listening on http://localhost:${port}/api/v1`));
