import React from 'react';
import clsx from 'clsx';
import Layout from '@theme/Layout';
import Link from '@docusaurus/Link';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import styles from './index.module.css';
import Hightlights from '../components/Highlights';

function Hero() {
    return (
        <header className={clsx('container', styles.heroBanner)}>
            <div className="row padding-horiz--md">
                <div className="col col--12">
                    <div className={clsx(styles.relative, 'row')}>
                        <div className="col">
                            <h1 className={styles.tagline}>
                                Knife4j 5.0.0<br />OpenAPI 文档与 MCP 调试
                            </h1>
                            <h1 aria-hidden="true" className={styles.tagline}>
                                <span>Knife4j</span> 5.0.0<br />OpenAPI 文档与 MCP 调试
                            </h1>
                        </div>
                    </div>
                    <div className="row">
                        <div className="col">
                            <h2>为 Spring Boot 应用生成接口文档、调试请求，连接 MCP 工具与资源。</h2>
                        </div>
                    </div>
                    <div className="row">
                        <div className="col">
                            <div className={styles.heroButtons}>
                                <Link to="/docs/quick-start" className={styles.getStarted}>开始使用 5.0.0</Link>
                                <Link to="/docs/quick-start/knife4j-5">选择 Java 组件</Link>
                                <a href='https://gitee.com/xiaoym/knife4j/stargazers' className={styles.giteeStar}><img src='https://gitee.com/xiaoym/knife4j/badge/star.svg?theme=gvp' alt='star'></img></a>

                                <iframe src="https://ghbtns.com/github-btn.html?user=xiaoymin&repo=knife4j&type=star&count=true&size=large" frameBorder="0" scrolling="0" width="170" height="30" title="GitHub"></iframe>

                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </header>
    );
}

function Contributor({ name, url, avatar }) {
    return (<div className={styles.contributor}>
        <a href={url} target='_blank'>
            <div alt={name} title={name}><img src={avatar} /></div>
        </a>
    </div>);
}

function Organization({ name, url, avatar }) {
    return (<div className={styles.organization}>
        <a href={url} target='_blank'>
            <div alt={name} title={name}><img src={avatar} /></div>
        </a>
    </div>);
}

function Contributors() {
    const contributorDatas = require('../../static/json/contributors1.json');

    return (
        <section className={clsx(styles.try, 'container')}>
            <div className="col">
                <div className={styles.contributorsHeader}>
                    <h1>Contributors</h1>
                    <div>Knife4j的发展离不开每一位Contributor的无私奉献～～！</div>
                </div>
                <div className={styles.contributos}>
                    {
                        contributorDatas.map((props, idx) => (
                            <Contributor key={idx} {...props} />
                        ))
                    }
                </div>
            </div>
        </section>
    );
}


function UseOrganization() {
    const contributorDatas = require('../../static/json/use_organization.json');

    return (
        <section className={clsx(styles.try, 'container')}>
            <div className="col">
                <div className={styles.organizationsHeader}>
                    <h1>正在使用 Knife4j 的企业 / 机构</h1>
                    <div>（如果您的企业也使用了 Knife4j，您可以 <a href='https://gitee.com/xiaoym/knife4j/issues/I6PIPK' target='_blank'>在此</a>提交）</div>
                </div>
                <div className={styles.organizations}>
                    {
                        contributorDatas.map((props, idx) => (
                            <Organization key={idx} {...props} />
                        ))
                    }
                </div>
            </div>
        </section>
    );
}

export default function Home() {
    const SvgLogo = require('../../static/img/knife4j-logo.svg').default;
    const { siteConfig } = useDocusaurusContext();
    return (
        <Layout
            title={`${siteConfig.title} · ${siteConfig.tagline}`}
            description={siteConfig.description}>
            <Hero />
            <Hightlights />
            <UseOrganization />
            <Contributors />

            <div className="container">
                <div className="row">
                    <div className="col text--center padding-top--lg padding-bottom--xl">
                        <SvgLogo className={styles.bottomLogo} />
                    </div>
                </div>
            </div>
        </Layout>
    );
}
