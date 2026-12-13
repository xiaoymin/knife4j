"use client";
import { useTranslations } from "next-intl";
export function useWorkspaceUiMessages() {
  const t = useTranslations();
  return {
    close: t("close"),
    sidebar: t("navigation"),
    toggleSidebar: t("toggleNav"),
    mobileSidebarDescription: t("navigation"),
    noData: t("noMatch"),
  };
}
