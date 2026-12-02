import Script from 'next/script'
import StorefrontUpload from './storefront-upload'
export default function Storefront(){return <>
<header>
<a className="brand" href="/" aria-label="Wiiwave Supply">
<svg viewBox="0 0 65 34" aria-hidden="true">
<path d="M1 3h8l8 19 8-19h8l8 19L51 3h9L44 32h-8l-8-18-8 18h-8z"/>
</svg>
<span>WIIWAVE<small>SUPPLY</small>
</span>
</a>
<nav>
<a href="#collection">คอลเลกชัน</a>
<button data-action="size">ตารางไซซ์</button>
</nav>
<div className="tools">
<button data-action="account" aria-label="บัญชีผู้ใช้">
<svg viewBox="0 0 24 24">
<circle cx="12" cy="7" r="4"/>
<path d="M4 21v-3c0-7 16-7 16 0v3"/>
</svg>
</button>
<button data-action="cart" aria-label="ตะกร้าสินค้า">
<svg viewBox="0 0 24 24">
<path d="M4 7h16l1 14H3zM8 8V6a4 4 0 0 1 8 0v2"/>
</svg>
<b id="count">0</b>
</button>
</div>
</header>
<main>
<section className="hero">
<div className="hero-copy">
<div className="drop">
<i>
</i> 2026 COLLECTION</div>
<h1>RACING<br/>
<em>JERSEY</em>
<span>.</span>
</h1>
<p>เสื้อเจอร์ซีย์คอลเลกชันแรกจาก Wiiwave<br/>เลือกสีที่เป็นตัวเอง ทั้งด้านหน้าและด้านหลัง</p>
<a className="primary" href="#collection">เลือกแบบเสื้อ <b>↘</b>
</a>
</div>
<div className="hero-art">
<div className="art-mark">W</div>
<img id="heroImg" src="/assets/black.webp" alt="เสื้อเจอร์ซีย์สีดำขลิบเขียวนีออน"/>
<div className="hero-bottom">
<span>
<small>FEATURED COLORWAY</small>
<strong id="heroTitle">MATTE BLACK</strong>
</span>
<div className="arrows">
<button data-action="prev" aria-label="สีก่อนหน้า">←</button>
<button data-action="next" aria-label="สีถัดไป">→</button>
</div>
</div>
<div className="art-id">WWS / SERIES 01</div>
</div>
</section>
<section id="collection">
<div className="section-line">
<div>
<span className="micro">WIIWAVE SUPPLY  /  COLLECTION 01</span>
<h2>เลือกสีของคุณ<span>.</span>
</h2>
</div>
<span className="amount">04 COLORWAYS</span>
</div>
<div id="cards">
</div>
</section>
</main>
<footer>
<button data-action="track">ติดตามคำสั่งซื้อ</button>
<span>© 2026 WIIWAVE SUPPLY</span>
<a href="/launch.html">แผนเปิดร้าน</a>
<a href="/admin">สำหรับผู้ดูแลร้าน ↗</a>
</footer>
<dialog id="panel">
<div className="modal-head">
<strong id="heading">
</strong>
<button data-action="close" aria-label="ปิด">×</button>
</div>
<div id="content">
</div>
</dialog>
<div role="status" id="toast">
</div>
<StorefrontUpload/>
<Script src="/shop.js" strategy="afterInteractive"/>
</>}
