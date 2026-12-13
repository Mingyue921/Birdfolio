import { useEffect, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { ChartIcon, LeafIcon, ShieldIcon, SparkIcon } from '../components/Icons'

export function AboutPage() {
  const { hash } = useLocation()
  const privacy = useRef<HTMLElement>(null)

  useEffect(() => {
    if (hash !== '#photo-privacy') return
    const frame = requestAnimationFrame(() => {
      privacy.current?.focus({ preventScroll: true })
      privacy.current?.scrollIntoView({ behavior: 'instant' })
    })
    return () => cancelAnimationFrame(frame)
  }, [hash])

  return <section className="page-section inner-page">
    <div className="section-heading left"><span className="eyebrow">About Birdfolio</span><h1>让 AI 能力进入可信的观察流程</h1><p>比赛版本聚焦“识别候选—人工确认—观察沉淀”，不宣称模型可以替代专业判断。</p></div>
    <p className="architecture-status">比赛目标架构 · 云资源与公网部署须以验收记录为准</p>
    <div className="architecture-card">
      <div className="arch-node client"><b>React Web / HarmonyOS</b><span>图片压缩、候选确认、离线记录</span></div><span className="arch-arrow">→</span>
      <div className="arch-node cloud"><b>华为云 ECS</b><span>Node.js API / Docker / HTTPS</span></div><span className="arch-arrow">→</span>
      <div className="arch-stack"><span>RDS PostgreSQL</span><span>DCS Redis</span><span>OBS 私有对象</span><span>MaaS 多模态</span></div>
    </div>
    <div className="principle-grid">
      <article><SparkIcon/><h3>可解释候选</h3><p>输出模型分数、上下文分数与照片可见特征，低置信度时明确要求复核。</p></article>
      <article id="photo-privacy" ref={privacy} tabIndex={-1}><ShieldIcon/><h3>照片与隐私</h3><p>上传前，浏览器会移除照片自带的拍摄信息。网页只记录你手动填写的大致地点。</p></article>
      <article><ChartIcon/><h3>云边协同</h3><p>Web 提供可访问的云端体验，HarmonyOS 客户端保留离线记录、地图与手账能力。</p></article>
      <article><LeafIcon/><h3>自然教育</h3><p>把一次识别转化为长期观察档案，面向个人观鸟、校园活动和公众科普。</p></article>
    </div>
    <div className="disclosure"><strong>当前版本说明</strong><p>本页面是 ICT 创新赛演示版本。AI 结果仅供辅助判断；演示账号期限、数据清理和公网云资源须以最终部署验收记录为准。商业发布前仍需完成备案域名、法律复核与更大规模模型评测。</p></div>
  </section>
}
