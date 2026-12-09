import { Book } from "../types";

export const books: Book[] = [
  {
    id: "7",
    title: "كتاب تعلم البرمجة كاملا",
    author: "مهدي صالح البلادي",
    price: 18, 
    originalPrice: 25, 
    description: "دليل شامل لتعلم البرمجة من الأساسيات حتى الاحتراف، يغطي أهم اللغات والتقنيات الحديثة.",
    category: "Programming",
    coverImage: "https://images.unsplash.com/photo-1542831371-29b0f74f9713?w=500&auto=format",
    fileUrl: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
    saleEndDate: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString()
  },
  {
    id: "8",
    title: "DARK GPT (الظلام)",
    author: "مهدي صالح البلادي",
    price: 10, 
    originalPrice: 15, 
    description: "استخدامات متقدمة للذكاء الاصطناعي في مجالات الأمن والحماية والوصول العميق. (نسخة للعرض المباشر)",
    category: "AI",
    coverImage: "https://images.unsplash.com/photo-1677442136019-21780ecad995?w=800&auto=format&q=80",
    fileUrl: "https://www.google.com",
    saleEndDate: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString(),
    openInBrowser: true,
    unlimitedAccess: true
  },
  {
    id: "9",
    title: "كتاب تعلم الأمن السيبراني كاملا",
    author: "مهدي صالح البلادي",
    price: 18, 
    originalPrice: 25, 
    description: "دليل شامل لتعلم الأمن السيبراني من الصفر، يغطي الحماية من الهجمات، تأمين الشبكات، وأخلاقيات الهاكينج.",
    category: "Cybersecurity",
    coverImage: "https://images.unsplash.com/photo-1550751827-4bd374c3f58b?w=800&auto=format&q=80",
    fileUrl: "https://www.w3.org/WAI/ER/tests/xhtml/testfiles/resources/pdf/dummy.pdf",
    saleEndDate: new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toISOString()
  }
];
