import React from 'react';
import clsx from 'clsx';
import styles from './Highlights.module.css';

const FeatureList = [
    {
        title: 'OpenAPI 文档与调试',
        Svg: require('../../static/img/features/important.svg').default,
        description: '在 /doc.html 查看模型、分享单个接口链接，填写请求参数并检查响应。支持导出 Markdown、Word 和离线 HTML。',
    },
    {
        title: 'Spring MVC 与 WebFlux',
        Svg: require('../../static/img/features/spring.svg').default,
        description: 'Java 17 起步，按 Spring Boot 3.5 或 4.x 以及应用的 Web 框架选择一个 starter。',
    },
    {
        title: '网关聚合',
        Svg: require('../../static/img/features/extend.svg').default,
        description: '在 Spring Cloud Gateway Server WebFlux 中，通过路由发现或手工配置将下游服务文档展示在同一入口。',
    },
    {
        title: 'MCP Playground',
        Svg: require('../../static/img/features/contributors.svg').default,
        description: 'Java 21 Servlet 应用可在 /doc-mcp.html 发现和调试 Tools、Prompts、Resources，配置模型后可查看工具调用过程。',
    },
];

function Feature({ Svg, title, description }) {
    return (
        <div className={clsx('col col--6')}>
            <div className="padding-horiz--md padding-bottom--md">
                <div className={styles.featureLine}>
                    <div className={styles.featureIcon}>
                        {Svg ? <Svg alt={title} /> : null}
                    </div>
                    <h3>{title}</h3>
                </div>
                <div>{description}</div>
            </div>
        </div>
    );
}

export default function Highlights() {
    const Svg = require('../../static/img/features/gradient.svg').default;
    return (
        <section className={styles.features}>
            {<Svg />}
            <div className="container">
                <div className="row">
                    {FeatureList.map((props, idx) => (
                        <Feature key={idx} {...props} />
                    ))}
                </div>
            </div>
        </section>
    );
}
