import { getStore } from "@netlify/blobs";

export default async (req) => {
  try {
    const secret = process.env.SYSTEM_SECRET;
    if (secret) {
      const header = req.headers.get("x-system-secret");
      if (header !== secret) {
        // allow GET without secret for reading, but block write
        if (req.method !== "GET") {
          return new Response(JSON.stringify({error:"Unauthorized"}), {status:401});
        }
      }
    }

    const store = getStore("team-data");
    const key = "team";

    if (req.method === "GET") {
      const data = await store.get(key, {type:"json"});
      return new Response(JSON.stringify(data || []), {headers:{"Content-Type":"application/json"}});
    }

    if (req.method === "POST") {
      const body = await req.json();
      await store.setJSON(key, body);
      return new Response(JSON.stringify({ok:true}), {headers:{"Content-Type":"application/json"}});
    }

    return new Response("Method not allowed", {status:405});
  } catch (e) {
    return new Response(JSON.stringify({error:e.message}), {status:500, headers:{"Content-Type":"application/json"}});
  }
}
