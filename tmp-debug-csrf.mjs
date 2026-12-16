import request from 'supertest';
import app from './src/app.ts';
const r = await request(app).get('/api/csrf-token');
console.log(r.status);
console.log(JSON.stringify(r.body));
