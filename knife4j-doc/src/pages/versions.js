import React from 'react';
import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';

export default function Versions() {
    return (
        <Layout title="Knife4j 版本">
            <main className="container margin-vert--lg">
                <h1>Knife4j 版本</h1>
                <h2>5.0.0 · 最新稳定版</h2>
                <p>2026 年 12 月 13 日发布，提供 Spring Boot 3.5 和 4.x 的 OpenAPI 文档与调试组件，以及面向 Java 21 Servlet 应用的 MCP starter。</p>
                <p><Link to="/docs/quick-start">快速开始</Link> · <Link to="/docs/quick-start/knife4j-5">组件接入指南</Link> · <Link to="/docs/changelog/5.0">更新日志</Link></p>
                <h2>历史版本</h2>
                <p><Link to="/docs/quick-start/knife4j-4">4.x 接入指南</Link> · <Link to="/docs/changelog">全部更新日志</Link></p>
            </main>
        </Layout>
    );
}
