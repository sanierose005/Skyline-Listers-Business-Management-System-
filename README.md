This readme file mentions part of the structure of my Skyline listers business management sales system, bakery system and website performance tracker 
I can't publish everything here and make my code repositories public because I don't want anyone to copy my engineering technics
If you're interested in getting along with me search my name first ie Tadiwanashe Manguku or Tadiwanashe sanierose online and you will get to see my live and fully functional B2B softwares

Skyline Listers


A business manager I built for small shops. Each business registers its own private workspace and handles stock, sales, customer credit, day close and reports from one place. It works on a phone, which is how most of my users will use it.

What it does:
- Sell: record a sale, scan the barcode with the phone camera, apply VAT, and send the receipt to the customer on WhatsApp
- Stock: add items with buy and sell prices, and do stock takes to see the variances
- Customer credit: sell on credit with a due date, record part payments, and send a WhatsApp reminder
- Day close: shows what you should have taken today so you can compare it with what was handed in
- Sales analytics: totals, sales per employee and recent sales
- Website analytics: page views, top pages, referrals and visitor cities for your business website
- Reports / CSV: monthly sales summary you can download
- Team: the owner adds staff as a Salesperson (sell only) or Manager (everything except team)

Sales made with no signal are saved on the phone and sent when the connection comes back.Deploying on Netlify
1. I will unzip the project.
2. In Netlify I will click Add new site, then Deploy manually, and drag in the files inside the folder, not the ZIP.
3. If the Functions don't build that way, I will put the folder on GitHub and connect it to Netlify instead.
4. Under Site configuration, then Environment variables, I will add:
   - `SKYLINE_SESSION_SECRET`: a long random string, 32 characters or more (`openssl rand -hex 32` makes one)
   - `SKYLINE_VAT_RATE`: optional, defaults to `0.15`. I will change it if the rate is different.
5. I will redeploy so the variables take effect.
6. I will open the site and register the business. Save the business code it shows you. Staff log in with that code, their username and their password.

Subscription
Each business pays $50 a month by EcoCash. When the time runs out the workspace locks, but nothing is deleted. The owner pays and enters the EcoCash confirmation code. I will check it and approve it, and then the workspace unlocks again.

Website tracking:
Each business can track one website. I will save the address in the Website analytics tab, copy the tracking code, and paste it just before `</body>` on every page. Visits only count when they come from the saved address. City data only shows for real visitors, so localhost shows as Unknown.

Before real use
I will test with two dummy businesses first and make sure neither can see the other's records. I will only put in real money records after that is done.

ZIMRA compliance
As a developer, making this system ZIMRA compliant is always my goal, and I will keep working toward it. For now the VAT figures and the CSV are management reports, not an official ZIMRA filing or fiscal-device integration. I will update this section as the system becomes compliant.

Files


-index.html: welcome page
- app/index.html: the whole interface
- netlify/functions/skyline.js: the backend that handles login, stock, sales, credit, day close, the team, payments and website tracking
- admin.html: control access only
- netlify.toml and package.json
