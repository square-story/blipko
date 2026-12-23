// Public bot identity (the official bot is also linked in README.md).
// Account linking still uses a short-lived token in Account.
const username = (
  process.env.TELEGRAM_BOT_USERNAME ||
  process.env.NEXT_PUBLIC_TELEGRAM_BOT_USERNAME ||
  "Blipko_bot"
).replace(/^@/, "");
export const telegramBotUrl =
  /^[a-zA-Z0-9_]{5,32}$/.test(username) && !username.startsWith("your_")
    ? `https://t.me/${username}`
    : "/dashboard/account";
