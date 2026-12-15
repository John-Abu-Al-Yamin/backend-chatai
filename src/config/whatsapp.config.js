import { normalizeLanguageCode } from "./suggested-questions.js";
import { INTENTS } from "./intents.js";

const WHATSAPP_CONFIG = Object.freeze({
  phone: process.env.WHATSAPP_PHONE || "201286976691",
  displayPhone: process.env.WHATSAPP_DISPLAY_PHONE || "01286976691",
  baseUrl: "https://wa.me",
});

const ACTION_LABELS = {
  en: "Contact us on WhatsApp",
  ar: "تواصل معنا عبر واتساب",
  de: "Kontaktieren Sie uns auf WhatsApp",
  fr: "Nous contacter sur WhatsApp",
  ru: "Написать нам в WhatsApp",
  el: "Επικοινωνία μέσω WhatsApp",
};

const REPLY_MESSAGES = {
  [INTENTS.RESERVATION]: {
    en: "I'd be happy to help you book a table! Contact our restaurant team directly on WhatsApp.",
    ar: "يسعدنا مساعدتك في حجز ترابيزة! تقدر تتواصل مباشرة مع فريق المطعم عن طريق واتساب.",
    de: "Wir helfen Ihnen gerne bei Ihrer Tischreservierung! Kontaktieren Sie unser Restaurant-Team direkt über WhatsApp.",
    fr: "Nous serions ravis de vous aider à réserver une table ! Contactez directement notre équipe sur WhatsApp.",
    ru: "Мы с радостью поможем вам забронировать столик! Свяжитесь с командой ресторана напрямую через WhatsApp.",
    el: "Θα χαρούμε πολύ να σας βοηθήσουμε να κλείσετε τραπέζι! Επικοινωνήστε απευθείας με την ομάδα του εστιατορίου μέσω WhatsApp.",
  },
  [INTENTS.CONTACT_STAFF]: {
    en: "I'd be happy to connect you with our restaurant team. You can contact them directly on WhatsApp.",
    ar: "يسعدني أوصلك بفريق المطعم. تقدر تتواصل معهم مباشرة عن طريق واتساب.",
    de: "Ich verbinde Sie gerne mit unserem Restaurant-Team. Sie können sie direkt über WhatsApp kontaktieren.",
    fr: "Je serai ravi de vous mettre en relation avec notre équipe. Vous pouvez les contacter directement sur WhatsApp.",
    ru: "Я с радостью свяжу вас с командой ресторана. Напишите им напрямую через WhatsApp.",
    el: "Θα χαρώ πολύ να σας συνδέσω με την ομάδα του εστιατορίου. Μπορείτε να τους απευθυνθείτε απευθείας μέσω WhatsApp.",
  },
};

const WHATSAPP_MESSAGES = {
  [INTENTS.RESERVATION]: {
    en: "Hello! I would like to book a table at your restaurant. Could you please help me with availability?",
    ar: "مرحباً! عايز أحجز ترابيزة في المطعم. ممكن تساعدني في معرفة الأماكن المتاحة؟",
    de: "Hallo! Ich möchte gerne einen Tisch in Ihrem Restaurant reservieren. Können Sie mir bei der Verfügbarkeit helfen?",
    fr: "Bonjour ! Je souhaite réserver une table dans votre restaurant. Pourriez-vous me renseigner sur les disponibilités ?",
    ru: "Здравствуйте! Я хотел(а) бы забронировать столик в вашем ресторане. Помогите, пожалуйста, узнать о свободных местах?",
    el: "Γεια σας! Θα ήθελα να κλείσω ένα τραπέζι στο εστιατόριό σας. Μπορείτε να με βοηθήσετε με τη διαθεσιμότητα;",
  },
  [INTENTS.CONTACT_STAFF]: {
    en: "Hello! I would like to speak with someone from the restaurant team.",
    ar: "مرحباً! عايز أكلم حد من فريق المطعم.",
    de: "Hallo! Ich möchte gerne mit jemandem vom Restaurant-Team sprechen.",
    fr: "Bonjour ! Je souhaite parler avec quelqu'un de l'équipe du restaurant.",
    ru: "Здравствуйте! Я хотел(а) бы поговорить с кем-то из команды ресторана.",
    el: "Γεια σας! Θα ήθελα να μιλήσω με κάποιον από την ομάδα του εστιατορίου.",
  },
};

const getWhatsAppUrl = (message) =>
  `${WHATSAPP_CONFIG.baseUrl}/${WHATSAPP_CONFIG.phone}?text=${encodeURIComponent(message || "")}`;

const getIntentReply = ({ intent, language }) => {
  const lang = normalizeLanguageCode(language);
  const messages = REPLY_MESSAGES[intent];
  if (!messages) return "";
  return messages[lang] || messages.en;
};

const buildWhatsAppAction = ({ intent, language }) => {
  const lang = normalizeLanguageCode(language);
  const messages = WHATSAPP_MESSAGES[intent];
  if (!messages) return null;

  const message = messages[lang] || messages.en;

  return {
    type: "whatsapp",
    label: ACTION_LABELS[lang] || ACTION_LABELS.en,
    phone: WHATSAPP_CONFIG.phone,
    displayPhone: WHATSAPP_CONFIG.displayPhone,
    message,
    url: getWhatsAppUrl(message),
  };
};

export {
  WHATSAPP_CONFIG,
  ACTION_LABELS,
  REPLY_MESSAGES,
  WHATSAPP_MESSAGES,
  getWhatsAppUrl,
  getIntentReply,
  buildWhatsAppAction,
};
