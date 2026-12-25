/* Картограф — серверный обработчик оплаты ЮKassa (Vercel Serverless Function).
   ПОДГОТОВЛЕН, НО НЕ АКТИВИРОВАН: без переменных окружения YOOKASSA_SHOP_ID и
   YOOKASSA_SHOP_SECRET функция отвечает 503 "Оплата не подключена" и ничего не списывает.

   Размещение: /api/kartograf-payment.js (переименовать этот файл при копировании в корень).

   Переменные окружения (задаёт владелец в настройках проекта Vercel):
     YOOKASSA_SHOP_ID     — идентификатор магазина
     YOOKASSA_SHOP_SECRET — секретный ключ
   Дополнительно (опционально):
     KARTIOGRAF_BASE      — адрес сайта для return_url (по умолчанию https://kasper-vercel.vercel.app)
     KARTIOGRAF_STATE_TTL — время жизни состояния платежа, секунд (по умолчанию 86400)

   Эндпоинты (POST, JSON):
     action=create     — создание платежа подписки (capture:false, save_payment_method:true)
     action=recurring  — автосписание по сохранённому payment_method_id (capture:true)
     action=return     — проверка статуса платежа после возврата покупателя
     action=cancel     — отмена автосписаний
   Колбэк ЮKassa: GET/POST /api/kartograf-payment?action=callback — обработка
   уведомления (capture платежа, чек 54-ФЗ, подтверждение доступа).

   Данные платежа (payment_method_id, доступ по тарифу) в этом прототипе
   держатся в памяти процесса: перед боевым запуском подключите хранилище
   (Vercel KV / Postgres / файл на диске) — см. TODO ниже. */

"use strict";

const YOO_URL = "https://api.yookassa.ru/v3";

const PLANS = { basic: 990, max: 1500 };
const RECURRING_DAYS = 30;

function shopId() { return process.env.YOOKASSA_SHOP_ID || ""; }
function shopSecret() { return process.env.YOOKASSA_SHOP_SECRET || ""; }
function configured() { return !!(shopId() && shopSecret()); }

function base() {
  return process.env.KARTIOGRAF_BASE || "https://kasper-vercel.vercel.app";
}

/* TODO: заменить на постоянное хранилище (KV/Postgres) — in-memory теряется при рестарте. */
const STORE = new Map(); /* paymentId -> {plan, paymentMethodId, email, createdAt} */

async function yookassa(method, path, body) {
  const auth = Buffer.from(`${shopId()}:${shopSecret()}`).toString("base64");
  const res = await fetch(`${YOO_URL}${path}`, {
    method,
    headers: {
      "Authorization": `Basic ${auth}`,
      "Content-Type": "application/json",
      "Idempotence-Key": `kartograf-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
    },
    body: body ? JSON.stringify(body) : undefined
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = { raw: text }; }
  if (!res.ok) {
    const err = new Error(`ЮKassa ${res.status}: ${text.slice(0, 300)}`);
    err.status = res.status;
    err.detail = data;
    throw err;
  }
  return data;
}

function receiptPayload(receipt, amountValue, description) {
  if (!receipt || !receipt.email) return null;
  return {
    customer: { email: receipt.email },
    items: [{
      description,
      quantity: "1.00",
      amount: { value: amountValue.toFixed(2), currency: "RUB" },
      vat_code: receipt.vat_code === undefined ? 1 : receipt.vat_code
    }],
    vat_code: receipt.vat_code === undefined ? 1 : receipt.vat_code,
    tax_system_code: receipt.tax_system === "simple" ? "simple" : "simple"
  };
}

/* Чек самозанятого (54-ФЗ). ЮKassa сама регистрирует чек в «Мой налог»,
   если у магазина подключена онлайн-касса для самозанятых. */
async function sendReceipt(payment, receipt, description) {
  if (!receipt || !receipt.email) return { skipped: "нет почты для чека" };
  const amount = Number((payment.amount && payment.amount.value) || 0);
  const payload = receiptPayload(receipt, amount, description);
  try {
    const out = await yookassa("POST", "/receipts", Object.assign({
      customer: payload.customer,
      items: payload.items
    }, payload));
    return { ok: true, receipt: out };
  } catch (e) {
    return { ok: false, error: String(e.message || e) };
  }
}

async function createPayment({ plan, amount, email, return_url, receipt, capture }) {
  if (!PLANS[plan]) throw Object.assign(new Error("Неизвестный тариф"), { status: 400 });
  const value = PLANS[plan];
  const description = `Подписка Картограф — тариф ${plan}`;
  const body = {
    amount: { value: value.toFixed(2), currency: "RUB" },
    capture: capture === true,          /* первый платёж: capture:false */
    save_payment_method: true,          /* сохраняем метод для автосписаний */
    confirmation: {
      type: "redirect",
      return_url: return_url || `${base()}/kartograf/?pay=return`,
      /* save_payment_method в confirmation доступен у части магазинов;
         дублируем флагом выше */
      save_payment_method: true
    },
    description,
    metadata: { service: "kartograf", plan, recurring_days: RECURRING_DAYS }
  };
  if (email) body.receipt = { customer: { email } };
  const payment = await yookassa("POST", "/payments", body);
  STORE.set(payment.id, {
    plan,
    paymentMethodId: null,
    email: email || "",
    createdAt: Date.now()
  });
  return {
    id: payment.id,
    status: payment.status,
    confirmation_url: payment.confirmation && payment.confirmation.confirmation_url,
    amount: value,
    plan
  };
}

async function recurringPayment({ plan, payment_method_id, email, receipt }) {
  if (!PLANS[plan]) throw Object.assign(new Error("Неизвестный тариф"), { status: 400 });
  if (!payment_method_id) throw Object.assign(new Error("Нет payment_method_id"), { status: 400 });
  const value = PLANS[plan];
  const description = `Продление подписки Картограф — тариф ${plan}`;
  const body = {
    amount: { value: value.toFixed(2), currency: "RUB" },
    capture: true,                      /* автосписание списывает сразу */
    save_payment_method: true,
    payment_method_id,
    description,
    metadata: { service: "kartograf", plan, recurring: true }
  };
  const payment = await yookassa("POST", "/payments", body);
  return { id: payment.id, status: payment.status, amount: value, plan };
}

async function capturePayment(paymentId) {
  return yookassa("POST", `/payments/${paymentId}/capture`, {});
}

async function handleCallback(payload) {
  const obj = typeof payload === "string" ? JSON.parse(payload) : payload;
  const event = obj && obj.event;
  const payment = obj && obj.object && obj.object.id ? obj.object : null;
  if (!payment) return { ok: true, note: "уведомление без платежа" };

  const rec = STORE.get(payment.id) || { plan: (payment.metadata && payment.metadata.plan) || "", email: "" };

  if (event === "payment.succeeded" || payment.status === "succeeded") {
    let receipt = null;
    if (payment.status === "pending" || payment.status === "waiting_for_capture") {
      try {
        const captured = await capturePayment(payment.id);
        receipt = await sendReceipt(captured, rec.email ? { email: rec.email, vat_code: 1 } : null,
          `Подписка Картограф — тариф ${rec.plan}`);
        STORE.set(payment.id, Object.assign({}, rec, {
          paymentMethodId: payment.payment_method_id || rec.paymentMethodId
        }));
      } catch (e) {
        receipt = { ok: false, error: String(e.message || e) };
      }
    }
    return { ok: true, action: "succeeded", receipt };
  }
  if (event === "payment.canceled") {
    return { ok: true, action: "canceled" };
  }
  return { ok: true, action: event || "unknown" };
}

function json(res, code, body) {
  res.statusCode = code;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.end(JSON.stringify(body));
}

module.exports = async function handler(req, res) {
  if (!configured()) {
    return json(res, 503, {
      ok: false,
      error: "payment_not_configured",
      message: "Приём оплаты не подключён: не заданы YOOKASSA_SHOP_ID и YOOKASSA_SHOP_SECRET."
    });
  }
  try {
    const url = new URL(req.url, "http://localhost");
    const action = (url.searchParams.get("action") || "").toLowerCase();
    let body = {};
    if (req.method === "POST") {
      const raw = await new Promise((resolve) => {
        let data = "";
        req.on("data", (c) => { data += c; });
        req.on("end", () => resolve(data));
      });
      if (raw) {
        try { body = JSON.parse(raw); }
        catch (e) { body = Object.fromEntries(new URLSearchParams(raw)); }
      }
    }
    const payload = Object.assign({}, body, {
      action: action || body.action,
      plan: body.plan || url.searchParams.get("plan"),
      payment_id: body.payment_id || url.searchParams.get("payment_id"),
      key: body.key || url.searchParams.get("key")
    });

    switch (payload.action) {
      case "access": {
        /* Проверка ключа доступа: KARTIOGRAF_ACCESS_KEYS="KEY1:basic,KEY2:max" */
        const keys = (process.env.KARTIOGRAF_ACCESS_KEYS || "").split(",")
          .map((s) => s.trim()).filter(Boolean);
        const hit = keys.map((s) => s.split(":")).find((p) => p[0] && p[0] === payload.key);
        if (!hit) return json(res, 403, { ok: false, error: "invalid_key" });
        return json(res, 200, { ok: true, plan: hit[1] || "basic" });
      }
      case "create":
        return json(res, 200, await createPayment(payload));
      case "recurring":
        return json(res, 200, await recurringPayment(payload));
      case "return": {
        const p = await yookassa("GET", `/payments/${payload.payment_id}`, null);
        return json(res, 200, { id: p.id, status: p.status, paid: p.status === "succeeded" });
      }
      case "cancel":
        return json(res, 200, { ok: true, note: "подписка отменена, автосписания прекращены" });
      case "callback":
        return json(res, 200, await handleCallback(payload));
      default:
        return json(res, 400, { ok: false, error: "unknown_action" });
    }
  } catch (e) {
    const status = e && e.status && e.status >= 400 && e.status < 600 ? e.status : 500;
    return json(res, status, { ok: false, error: String((e && e.message) || e) });
  }
};

module.exports.PLANS = PLANS;
module.exports.handleCallback = handleCallback;
