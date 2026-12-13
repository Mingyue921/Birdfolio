import { useRef, type PointerEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowIcon, CameraIcon, ChartIcon, CheckIcon, LeafIcon, SparkIcon } from '../components/Icons'
import heroBirdUrl from '../../../entry/src/main/resources/base/media/bird_hero.jpg'
import './HomePage.css'

export function HomePage() {
  const photo = useRef<HTMLElement>(null)

  function moveLens(event: PointerEvent<HTMLElement>) {
    const figure = photo.current
    if (!figure || event.pointerType !== 'mouse') return
    const bounds = figure.getBoundingClientRect()
    const x = event.clientX - bounds.left
    const y = event.clientY - bounds.top
    const inside = x >= 0 && x <= bounds.width && y >= 0 && y <= bounds.height
    if (inside) {
      figure.style.setProperty('--lens-x', `${x}px`)
      figure.style.setProperty('--lens-y', `${y}px`)
    }
    figure.toggleAttribute('data-lens-active', inside)
  }

  return <>
    <section className="home-hero" aria-labelledby="home-title" onPointerMove={moveLens}
      onPointerLeave={() => photo.current?.removeAttribute('data-lens-active')}>
      <figure ref={photo} className="cover-photo">
        <img src={heroBirdUrl} alt="普通翠鸟栖在枝头" fetchPriority="high" width={1600} height={1068}/>
        <div className="cover-lens" aria-hidden="true">
          <img src={heroBirdUrl} alt="" width={1600} height={1068}/>
        </div>
      </figure>
      <div className="cover-content">
        <div className="cover-copy">
          <span className="eyebrow hero-label"><SparkIcon size={18}/> AI 辅助自然观察</span>
          <h1 id="home-title">看见一只鸟，<br/><em>读懂一场相遇。</em></h1>
          <p>用一张照片找到可能的鸟种，亲自确认，把这次相遇存进观察记录。</p>
          <div className="cover-actions">
            <Link className="button primary" to="/identify">开始 AI 识鸟 <ArrowIcon/></Link>
            <Link className="cover-link" to="/about">了解技术架构 <ArrowIcon size={15}/></Link>
          </div>
        </div>
        <div className="cover-footer">
          <a className="cover-link cover-scroll" href="#observation-flow">向下看识鸟流程 <span aria-hidden="true">↓</span></a>
          <p className="cover-caption"><strong>普通翠鸟</strong> <i lang="la">Alcedo atthis</i></p>
        </div>
      </div>
    </section>
    <section id="observation-flow" className="page-section flow-section home-layer">
      <div className="section-heading" data-reveal>
        <span className="flow-label">完整闭环</span>
        <h2 className="flow-title"><span>AI 不是答案，</span><span>是观察的起点</span></h2>
        <p>从照片到结构化记录，关键决定始终掌握在用户手中。</p>
      </div>
      <div className="flow-grid">
        <article><span className="step">01</span><CameraIcon/><h3>上传照片</h3><p>浏览器压缩图片并清除 EXIF，原始元数据不会进入识别请求。</p></article>
        <article><span className="step">02</span><SparkIcon/><h3>生成候选</h3><p>云端多模态识别服务返回 Top 3 与可见辨识依据。</p></article>
        <article><span className="step">03</span><CheckIcon/><h3>人工确认</h3><p>结合地点、季节与栖息地复核，不把模型猜测当作事实。</p></article>
        <article><span className="step">04</span><ChartIcon/><h3>沉淀记录</h3><p>确认后生成观察，实时更新个人物种与时间趋势。</p></article>
      </div>
    </section>
    <section className="page-section value-band home-layer" data-reveal>
      <div><LeafIcon size={36}/><h2>为公众观鸟与自然教育而设计</h2></div>
      <p>看到不认识的鸟，可以先在网页上用照片查一查。出门观鸟时，也能用 HarmonyOS 应用看地图、离线记下见闻，再整理成自己的观鸟手账。</p>
      <Link className="text-link" to="/about">查看产品边界 <ArrowIcon/></Link>
    </section>
  </>
}
