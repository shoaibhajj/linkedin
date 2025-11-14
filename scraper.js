const playwright = require("playwright");

async function runScrape({ li_at }) {
  if (!li_at) throw new Error("li_at cookie required");

  const browser = await playwright.chromium.launch({
    args: ["--no-sandbox", "--disable-setuid-sandbox"],
    headless: true,
  });

  const context = await browser.newContext({
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64)...",
    viewport: { width: 1280, height: 800 },
  });

  // set LinkedIn cookie
  await context.addCookies([
    {
      name: "li_at",
      value: li_at,
      domain: ".www.linkedin.com",
      path: "/",
      httpOnly: true,
      secure: true,
    },
  ]);

  const page = await context.newPage();

  // go to connections page
  await page.goto(
    "https://www.linkedin.com/mynetwork/invite-connect/connections/",
    { waitUntil: "domcontentloaded", timeout: 60000 }
  );

  // scroll loop to load everything
  let previousHeight = 0;
  for (let i = 0; i < 40; i++) {
    // adjust max attempts
    const height = await page.evaluate(() => {
      window.scrollBy(0, window.innerHeight);
      return document.body.scrollHeight;
    });
    if (height === previousHeight) break;
    previousHeight = height;
    await page.waitForTimeout(1000);
  }

  // extract nodes - CSS selectors might change; inspect and update
  const rows = await page.evaluate(() => {
    const items = [];
    // LinkedIn uses .mn-connection-card, but update if structure changed
    document.querySelectorAll("li.artdeco-list__item").forEach((li) => {
      try {
        const nameEl =
          li.querySelector("span.mn-connection-card__name") ||
          li.querySelector("span.entity-result__title-text");
        const occupationEl =
          li.querySelector(".mn-connection-card__occupation") ||
          li.querySelector(".entity-result__primary-subtitle");
        const profileAnchor = li.querySelector("a") || null;
        const profileUrl = profileAnchor
          ? profileAnchor.href.split("?")[0]
          : null;

        if (!nameEl || !profileUrl) return;

        const name = nameEl.innerText.trim();
        const titleCompany = occupationEl ? occupationEl.innerText.trim() : "";
        // try to split title and company if "Title at Company"
        let title = "";
        let company = "";
        if (titleCompany.includes(" at ")) {
          const parts = titleCompany.split(" at ");
          title = parts[0].trim();
          company = parts.slice(1).join(" at ").trim();
        } else {
          title = titleCompany;
        }

        // location & mutuals may be inside
        const locationEl = li.querySelector(".mn-connection-card__location");
        const location = locationEl ? locationEl.innerText.trim() : "";

        items.push({
          name,
          title,
          company,
          location,
          profileUrl,
          // other fields can be added if available
        });
      } catch (e) {
        // ignore
      }
    });

    return items;
  });

  await browser.close();
  // return array of objects
  return rows;
}

module.exports = { runScrape };
