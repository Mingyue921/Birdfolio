import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import * as echarts from 'echarts/core'
import { LineChart } from 'echarts/charts'
import { GridComponent, TooltipComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import EChartsReactCore from 'echarts-for-react/lib/core'
import { ChartIcon, LeafIcon, MapIcon, SparkIcon } from '../components/Icons'
import { LoadingBlock, StatePanel } from '../components/StatePanel'
import { api, friendlyApiError } from '../services/api'
import { useSession } from '../services/session'
import './DashboardPage.css'

echarts.use([LineChart, GridComponent, TooltipComponent, CanvasRenderer])

export function DashboardPage() {
  const { session, loginDemo } = useSession()
  const query = useQuery({ queryKey: ['observations', session?.user?.id], queryFn: api.observations, enabled: Boolean(session) })
  const model = useMemo(() => {
    const rows = query.data || []; const months = new Map<string, number>(); const places = new Map<string, number>(); const species = new Map<string, number>(); const habitats = new Map<string, number>()
    rows.forEach(row => {
      const date = new Date(String(row.observedAt || row.date || row.createdAt || ''))
      const month = Number.isNaN(date.getTime()) ? '待补充' : `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
      months.set(month, (months.get(month) || 0) + 1)
      const place = String(row.placeName || row.locationName || '未填写'); places.set(place, (places.get(place) || 0) + 1)
      const speciesName = String(row.speciesName || row.name || row.speciesId || '待核对'); species.set(speciesName, (species.get(speciesName) || 0) + 1)
      const habitatName = String(row.habitat || '未分类'); habitats.set(habitatName, (habitats.get(habitatName) || 0) + 1)
    })
    return { total: rows.length, speciesCount: species.size, months: [...months.entries()].sort(), places: [...places.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6), species: [...species.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5), habitats: [...habitats.entries()].sort((a, b) => b[1] - a[1]) }
  }, [query.data])
  const option = { color: ['#2f6a50'], grid: { left: 34, right: 18, top: 36, bottom: 32 }, xAxis: { type: 'category', data: model.months.map(item => item[0]), boundaryGap: false, axisLine: { lineStyle: { color: '#c9d5cc' } } }, yAxis: { type: 'value', minInterval: 1, splitLine: { lineStyle: { color: '#edf1ee' } } }, tooltip: { trigger: 'axis', backgroundColor: '#173629', borderWidth: 0, textStyle: { color: '#fff' } }, series: [{ type: 'line', data: model.months.map(item => item[1]), smooth: true, symbolSize: 9, lineStyle: { width: 3 }, areaStyle: { color: 'rgba(47,106,80,.12)' } }] }
  return <section className="page-section inner-page">
    <div className="section-heading left"><span className="eyebrow">Personal Dashboard</span><h1>把相遇汇成长期的自然观察</h1><p>数据由当前账号的真实观察在浏览器端聚合，不展示虚构增长率。</p></div>
    {!session && <StatePanel title="需要演示会话" action={<button className="button primary" onClick={() => void loginDemo()}>快捷进入</button>}>进入后查看当前隔离账号的真实观察统计。</StatePanel>}
    {query.isLoading && <LoadingBlock label="正在生成统计…"/>}
    {query.isError && <StatePanel title="统计加载失败" tone="error">{friendlyApiError(query.error)}</StatePanel>}
    {session && query.data && <>
      <div className="metric-grid"><article><ChartIcon/><span>观察次数</span><b>{model.total}</b><small>当前账号累计</small></article><article><LeafIcon/><span>记录鸟种</span><b>{model.speciesCount}</b><small>按已确认鸟种去重</small></article><article><MapIcon/><span>观察地区</span><b>{model.places.length}</b><small>仅统计粗粒度地点</small></article></div>
      <div className="dashboard-grid"><article className="chart-card card"><div className="panel-heading"><div><span className="eyebrow">Observation Rhythm</span><h2>月度观察趋势</h2></div><small>悬停查看频次</small></div>{model.months.length ? <EChartsReactCore echarts={echarts} option={option} style={{ height: 320 }}/>: <p className="muted">确认一次观察后生成趋势。</p>}</article>
      <article className="place-card card"><span className="eyebrow">Places</span><h2>粗粒度地点</h2>{model.places.length ? <ol>{model.places.map(([name, count]) => <li key={name}><span>{name}</span><b>{count}</b></li>)}</ol> : <p className="muted">暂无地点数据。</p>}<small>仅汇总当前账号填写的地点名称。</small></article></div>
      <div className="insight-grid">
        <article className="ranking-card card"><div className="panel-heading"><div><span className="eyebrow">Top Species</span><h2>最常记录鸟种</h2></div><SparkIcon/></div>{model.species.length ? <ol>{model.species.map(([name, count], index) => <li key={name}><span className="rank-index">{index + 1}</span><div><b>{name}</b><i style={{ width: `${Math.max(10, count / model.species[0][1] * 100)}%` }}/></div><strong>{count} 次</strong></li>)}</ol> : <p className="muted">暂无鸟种排行。</p>}</article>
        <article className="habitat-card card"><div className="panel-heading"><div><span className="eyebrow">Habitat Mix</span><h2>生境构成</h2></div><LeafIcon/></div>{model.habitats.length ? <><div className="habitat-bar">{model.habitats.map(([name, count], index) => <span key={name} className={`tone-${index % 4}`} style={{ width: `${count / model.total * 100}%` }} title={`${name} ${count} 次`}/>)}</div><ul>{model.habitats.map(([name, count], index) => <li key={name}><span className={`habitat-dot tone-${index % 4}`}/><b>{name}</b><strong>{Math.round(count / model.total * 100)}%</strong><small>{count} 次</small></li>)}</ul></> : <p className="muted">暂无生境数据。</p>}</article>
      </div>
    </>}
  </section>
}
