import type { Metadata } from "next";
import { Geist, Geist_Mono, Outfit } from "next/font/google";
import { AppToaster } from "@/components/app-toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { RemotePlayListener } from "@/components/remote-play-listener";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "24fps",
  description:
    "Browse, stream, and download files from your TorBox cloud storage. Self-hosted, secure, and fast.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${outfit.variable} dark h-full antialiased`}
      suppressHydrationWarning
      data-scroll-behavior="smooth"
    >
      <head>
        <meta name="darkreader-lock" />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{document.documentElement.classList.add("dark");function n(h){if(typeof h!=="string")return null;var m=h.trim().replace(/^#/,"");if(/^[0-9a-fA-F]{3}$/.test(m))return("#"+m[0]+m[0]+m[1]+m[1]+m[2]+m[2]).toLowerCase();if(/^[0-9a-fA-F]{6}$/.test(m))return("#"+m).toLowerCase();return null}function rgb(h){return[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)]}function hex(r,g,b){function c(v){return Math.max(0,Math.min(255,Math.round(v))).toString(16).padStart(2,"0")}return"#"+c(r)+c(g)+c(b)}function mix(a,b,t){var x=rgb(a),y=rgb(b);return hex(x[0]+(y[0]-x[0])*t,x[1]+(y[1]-x[1])*t,x[2]+(y[2]-x[2])*t)}function lin(c){return c<=0.04045?c/12.92:Math.pow((c+0.055)/1.055,2.4)}function fgFor(h){var v=rgb(h);var y=0.2126*lin(v[0]/255)+0.7152*lin(v[1]/255)+0.0722*lin(v[2]/255);return y>0.4?"#171923":"#faf8f5"}var raw=localStorage.getItem("24fps-colors");var o={};var keys=["accent","ring","primaryForeground","background","card","menu","border","muted","text","mutedText","destructive"];if(raw){var p=JSON.parse(raw);if(p&&typeof p==="object"){keys.forEach(function(k){var v=n(p[k]);if(v)o[k]=v})}}else{var leg=n(localStorage.getItem("24fps-accent"));if(leg)o.accent=leg}if(!Object.keys(o).length)return;var d={accent:"#a78bfa",ring:"#a78bfa",background:"#101214",card:"#191b1e",menu:"#1f2226",text:"#e9ebef",destructive:"#e24947"};var c={accent:o.accent||d.accent,ring:o.ring||d.ring,background:o.background||d.background,card:o.card||d.card,menu:o.menu||d.menu,text:o.text||d.text,destructive:o.destructive||d.destructive};c.primaryForeground=o.primaryForeground||fgFor(c.accent);c.border=o.border||mix(c.card,c.text,0.13);c.muted=o.muted||mix(c.background,c.card,0.55);c.mutedText=o.mutedText||mix(c.text,c.background,0.34);var st=document.documentElement.style;var mr=rgb(c.menu);st.setProperty("--primary",c.accent);st.setProperty("--ring",c.ring);st.setProperty("--primary-foreground",c.primaryForeground);st.setProperty("--background",c.background);st.setProperty("--foreground",c.text);st.setProperty("--muted",c.muted);st.setProperty("--muted-foreground",c.mutedText);st.setProperty("--card",c.card);st.setProperty("--card-foreground",c.text);st.setProperty("--secondary",mix(c.card,c.text,0.05));st.setProperty("--secondary-foreground",mix(c.text,c.card,0.1));st.setProperty("--accent",mix(c.card,c.text,0.08));st.setProperty("--accent-foreground",c.text);st.setProperty("--border",c.border);st.setProperty("--input",c.border);st.setProperty("--popover",c.menu);st.setProperty("--popover-foreground",c.text);st.setProperty("--menu-surface","rgba("+mr[0]+","+mr[1]+","+mr[2]+",0.96)");st.setProperty("--destructive",c.destructive);st.setProperty("--destructive-foreground",fgFor(c.destructive))}catch(e){}})();`,
          }}
        />
      </head>
      <body className="min-h-full flex flex-col">
        <TooltipProvider delayDuration={200}>
          {children}
        </TooltipProvider>
        <RemotePlayListener />
        <AppToaster />
      </body>
    </html>
  );
}
