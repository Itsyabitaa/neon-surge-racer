import "./globals.css";

export const metadata = {
  title: "Neon Surge — Arcade Combat Racer",
  description:
    "An original 3D arcade combat racer for the browser. Three tracks, three cars, eight weapons, drifting and Overdrive.",
  icons: {
    icon: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='14' fill='%2307091f'/%3E%3Cpath d='M36 4 14 38h14l-4 22L48 24H33z' fill='%2300e5ff'/%3E%3C/svg%3E",
  },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  userScalable: false,
  themeColor: "#07091f",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
