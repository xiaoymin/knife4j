# Knife4j React

使用 Next.js App Router 的静态导出。修改 Next 配置前先查阅本地 node_modules/next/dist/docs。保持 Java 应用的 /doc.html 入口和上下文相对资源路径。

页面查询使用 TanStack Query，调试请求使用 mutation，表单使用 React Hook Form 和 Zod。用户可见文案由 next-intl 管理，保持 messages 中两种语言的键一致。开发和验证需兼容 HTTP 内网地址，mock 数据仅在开发环境加载。

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
