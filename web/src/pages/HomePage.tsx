import { Link } from 'react-router-dom'
import { ArrowIcon, CameraIcon, ChartIcon, CheckIcon, LeafIcon, MapIcon, ShieldIcon, SparkIcon } from '../components/Icons'
import heroBirdUrl from '../../../entry/src/main/resources/base/media/bird_hero.jpg'
import './HomePage.css'

export function HomePage() {
  return <>
    <section className="hero page-section home-hero">
      <div className="hero-copy reveal">
        <span className="eyebrow hero-label"><SparkIcon size={18}/> AI 辅助自然观察</span>
        <h1>看见一只鸟，<br/><em>读懂一场相遇。</em></h1>
        <p>Birdfolio Cloud 用多模态 AI 缩小识别范围，再由你完成最终确认。照片、地点、季节与观察感受，从此沉淀为可信的自然档案。</p>
        <div className="button-row"><Link className="button primary" to="/identify">开始 AI 识鸟 <ArrowIcon/></Link><Link className="button ghost" to="/about">了解技术架构</Link></div>
        <div className="trust-row"><span><CheckIcon size={17}/>AI 只给候选</span><span><CheckIcon size={17}/>确认后才记录</span><span><CheckIcon size={17}/>仅填写粗粒度地点</span></div>
      </div>
      <div className="hero-visual reveal delay" aria-label="可信识鸟流程示意">
        <img className="hero-bird-photo" src={heroBirdUrl} alt="普通翠鸟自然观察照片"/>
        <div className="hero-photo-shade"/>
        <div className="specimen-card"><span>首位候选 · 待人工确认</span><b>普通翠鸟</b><i>Alcedo atthis</i><div className="score-ring"><strong>92%</strong><small>综合</small></div></div>
        <div className="photo-annotation note-one"><MapIcon size={17}/><span>地点与季节<b>上下文研判</b></span></div>
        <div className="photo-annotation note-two"><ShieldIcon size={17}/><span>隐私保护<b>粗粒度地点</b></span></div>
      </div>
    </section>
    <section className="page-section flow-section home-layer" data-reveal>
      <div className="section-heading"><span className="eyebrow flow-label">完整闭环</span><h2>AI 不是答案，是观察的起点</h2><p>从照片到结构化记录，关键决定始终掌握在用户手中。</p></div>
      <div className="flow-grid">
        <article><span className="step">01</span><CameraIcon/><h3>上传照片</h3><p>浏览器压缩图片并清除 EXIF，原始元数据不会进入识别请求。</p></article>
        <article><span className="step">02</span><SparkIcon/><h3>生成候选</h3><p>云端多模态识别服务返回 Top 3 与可见辨识依据。</p></article>
        <article><span className="step">03</span><CheckIcon/><h3>人工确认</h3><p>结合地点、季节与栖息地复核，不把模型猜测当作事实。</p></article>
        <article><span className="step">04</span><ChartIcon/><h3>沉淀记录</h3><p>确认后生成观察，实时更新个人物种与时间趋势。</p></article>
      </div>
    </section>
    <section className="page-section value-band home-layer" data-reveal>
      <div><LeafIcon size={36}/><h2>为公众观鸟与自然教育而设计</h2></div>
      <p>降低入门门槛，也保留科学观察所需的谨慎。Web 聚焦云端识别闭环，HarmonyOS 承载地图、离线记录与自然手账。</p>
      <Link className="text-link" to="/about">查看产品边界 <ArrowIcon/></Link>
    </section>
  </>
}
