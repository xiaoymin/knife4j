import type { ReactNode } from "react";
import "./style.css";

export const metadata = { title: "Knife4j" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
