const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');

const port = Number(process.env.PORT || 3000);
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_SERVICE_KEY;

const categories = [
  'Laptops & Tablets', 'Audio & Electronics', 'Books & Stationery',
  'Bags & Backpacks', 'Clothing & Sneakers', 'Calculators & Study Tools',
  'Computer Accessories', 'Sports & Fitness', 'Other Student Essentials'
];

async function readListings() {
  const res = await fetch(`${supabaseUrl}/rest/v1/listings?select=*&order=createdAt.desc`, {
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`
    }
  });
  if (!res.ok) throw new Error('Failed to load listings from Supabase');
 const text = await res.text();

try {
  return JSON.parse(text);
} catch {
  console.error(
    'Expected JSON. Status:',
    res.status,
    'Content-Type:',
    res.headers.get('content-type')
  );
  throw new Error('Supabase returned a non-JSON response');
}
}

async function saveListing(listing) {
  const res = await fetch(`${supabaseUrl}/rest/v1/listings`, {
    method: 'POST',
    headers: {
      apikey: supabaseKey,
      Authorization: `Bearer ${supabaseKey}`,
      'Content-Type': 'application/json',
      Prefer: 'return=minimal'
    },
    body: JSON.stringify(listing)
  });
  if (!res.ok) {
    const error = await res.text();
    console.error('Supabase error:', res.status, error);
    throw new Error('Failed to save listing to Supabase');
  }
}

function reply(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(value));
}

async function handle(req, res) {
  const pathname = new URL(req.url, 'http://localhost').pathname;

  if (req.method === 'GET' && pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(await fs.readFile(path.join(__dirname, 'index.html')));
  }

  if (pathname === '/api/listings' && req.method === 'GET') {
    return reply(res, 200, await readListings());
  }

  if (pathname === '/api/listings' && req.method === 'POST') {
    let body = '';
    for await (const chunk of req) {
      body += chunk.toString();
      if (body.length > 5700000) return reply(res, 413, { error: 'Photo is too large.' });
    }

    let input;
    try { input = JSON.parse(body); } catch { return reply(res, 400, { error: 'Invalid listing.' }); }

    if (!input || typeof input.title !== 'string' || !input.title.trim() ||
        !Number.isFinite(input.price) || input.price < 1 ||
        !categories.includes(input.category) || typeof input.seller !== 'string' ||
        !input.seller.trim() || typeof input.location !== 'string' || !input.location.trim() ||
        !['Like new', 'Good', 'Fair', 'New'].includes(input.condition)) {
      return reply(res, 400, { error: 'Please complete all listing fields.' });
    }

    const image = typeof input.image === 'string' ? input.image : '';
    if (image && !/^data:image\/(png|jpeg|webp|gif|avif);base64,[A-Za-z0-9+/=]+$/i.test(image)) {
      return reply(res, 400, { error: 'Choose a JPG, PNG, WebP, GIF or AVIF photo.' });
    }

    const listing = {
      id: crypto.randomUUID(),
      title: input.title.trim().slice(0, 70),
      price: input.price,
      category: input.category,
      condition: input.condition,
      seller: input.seller.trim().slice(0, 40),
      location: input.location.trim().slice(0, 60),
      image,
      createdAt: new Date().toISOString()
    };

    await saveListing(listing);
    return reply(res, 201, listing);
  }

  reply(res, 404, { error: 'Page not found.' });
}

http.createServer((req, res) => handle(req, res).catch(error => {
  console.error(error);
  if (!res.headersSent) reply(res, 500, { error: 'Could not save or load listings.' });
  else res.end();
})).listen(port, '0.0.0.0', () => console.log('Campus Bazaar is running on port ' + port));
