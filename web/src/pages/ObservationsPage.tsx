import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router-dom'
import { CameraIcon, LeafIcon, MapIcon } from '../components/Icons'
import { LoadingBlock, StatePanel } from '../components/StatePanel'
import { api, friendlyApiError } from '../services/api'
import { useSession } from '../services/session'
import './ObservationsPage.css'

function formatDate(value: unknown) {
  const date = new Date(String(value || ''))
  return Number.isNaN(date.getTime()) ? '时间待补充' : new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short' }).format(date)
}

function ObservationPhoto({ source, species, accountId }: { source: string; species: string; accountId?: string }) {
  const isPrivate = source.startsWith('/media/')
  const photo = useQuery({
    queryKey: ['observation-photo', accountId, source],
    queryFn: ({ signal }) => api.observationPhoto(source, signal),
    enabled: isPrivate,
    gcTime: 0,
    retry: false,
    staleTime: Infinity,
  })
  const [objectUrl, setObjectUrl] = useState('')
  const [decodeFailed, setDecodeFailed] = useState(false)
  const viewer = useRef<HTMLDialogElement>(null)
  const titleId = useId()

  useEffect(() => {
    if (!photo.data) return
    const url = URL.createObjectURL(photo.data)
    setObjectUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [photo.data])

  if (photo.isError || decodeFailed) {
    return <div className="archive-photo-state">
      <CameraIcon size={24}/>
      <span>照片暂不可用</span>
      {photo.isError && <button type="button" onClick={() => void photo.refetch()}>重新加载</button>}
    </div>
  }

  const src = isPrivate ? objectUrl : source
  if (!src) return <div className="archive-photo-state" role="status">正在加载照片…</div>

  return <>
    <button type="button" className="archive-photo-trigger" aria-label={`放大${species}的观察照片`} aria-haspopup="dialog" onClick={() => viewer.current?.showModal()}>
      <img src={src} alt={`${species}的观察照片`} decoding="async" loading="lazy" onError={() => setDecodeFailed(true)}/>
      <span className="archive-photo-zoom" aria-hidden="true">查看大图</span>
    </button>
    <dialog ref={viewer} className="archive-photo-viewer" aria-labelledby={titleId} onClick={event => {
      if (event.target === event.currentTarget) event.currentTarget.close()
    }}>
      <figure className="archive-photo-frame">
        <button type="button" className="archive-photo-close" aria-label="关闭大图" onClick={() => viewer.current?.close()}>×</button>
        <img src={src} alt={`${species}的观察照片`} decoding="async" loading="lazy"/>
        <figcaption id={titleId}>{species}</figcaption>
      </figure>
    </dialog>
  </>
}

export function ObservationsPage() {
  const { session, loginDemo } = useSession()
  const [search, setSearch] = useState('')
  const [habitat, setHabitat] = useState('全部')
  const [expanded, setExpanded] = useState('')
  const accountId = session?.user?.id
  const query = useQuery({ queryKey: ['observations', accountId], queryFn: api.observations, enabled: Boolean(session) })
  const habitats = useMemo(() => ['全部', ...new Set((query.data || []).map(item => String(item.habitat || '未分类')))], [query.data])
  const filtered = useMemo(() => (query.data || []).filter(item => {
    const text = `${item.speciesName || item.name || item.speciesId || ''} ${item.placeName || item.locationName || ''} ${item.habitat || ''}`.toLowerCase()
    return (!search.trim() || text.includes(search.trim().toLowerCase())) && (habitat === '全部' || String(item.habitat || '未分类') === habitat)
  }), [query.data, search, habitat])
  return <section className="page-section inner-page observation-archive">
    <header className="section-heading left">
      <h1>观察记录</h1>
      <p>查看当前演示账号的观察，按鸟种、地点或生境查找。</p>
    </header>
    {!session && <StatePanel title="先进入隔离的演示会话" action={<button className="button primary" onClick={() => void loginDemo()}>快捷进入</button>}>临时账号有效 24 小时，数据与其他体验者隔离。</StatePanel>}
    {query.isLoading && <LoadingBlock label="正在读取观察记录…"/>}
    {query.isError && <StatePanel title="观察记录加载失败" tone="error" action={<button className="button ghost" onClick={() => void query.refetch()}>重试</button>}>{friendlyApiError(query.error)}</StatePanel>}
    {query.data?.length === 0 && <div className="empty-result card"><CameraIcon size={34}/><h2>还没有观察记录</h2><p>完成一次 AI 候选确认后，记录会出现在这里。</p><Link className="button primary" to="/identify">开始识鸟</Link></div>}
    {query.data && query.data.length > 0 && <div className="archive-tools">
      <label className="archive-search"><span className="visually-hidden">搜索观察</span><input value={search} onChange={event => setSearch(event.target.value)} placeholder="搜索鸟种、地点或生境"/></label>
      <div className="filter-chips" role="group" aria-label="按生境筛选">{habitats.map(item => <button key={item} aria-pressed={habitat === item} className={habitat === item ? 'active' : ''} onClick={() => setHabitat(item)}>{item}{item === '全部' ? ` · ${query.data.length}` : ''}</button>)}</div>
    </div>}
    {query.data && query.data.length > 0 && filtered.length === 0 && <div className="empty-result compact card"><LeafIcon/><h2>没有匹配的观察</h2><button className="button ghost" onClick={() => { setSearch(''); setHabitat('全部') }}>清除筛选</button></div>}
    <div className="observation-grid">{filtered.map(item => {
      const imageUrl = String(item.imageUrl || item.photoUrl || item.imageUri || item.thumbnailUrl || '')
      const species = String(item.speciesName || item.name || item.speciesId || '鸟种待核对')
      const observationDate = item.observedAt || item.date || item.createdAt
      const isExpanded = expanded === item.id
      return <article className={`observation-card ${isExpanded ? 'expanded' : ''}`} key={item.id}>
        <div className="observation-art">{imageUrl
          ? <ObservationPhoto key={JSON.stringify([accountId, imageUrl])} source={imageUrl} species={species} accountId={accountId}/>
          : <div className="archive-photo-state"><LeafIcon size={24}/><span>未附照片</span></div>}
        </div>
        <div className="observation-copy"><h2>{species}</h2><span className="observation-date">{formatDate(observationDate)}</span><p><MapIcon size={16}/>{String(item.placeName || item.locationName || '地点未填写')}{item.fuzzyLocation !== false ? ' · 模糊位置' : ''}</p>
          <button className="record-detail-toggle" onClick={() => setExpanded(isExpanded ? '' : item.id)} aria-expanded={isExpanded}>{isExpanded ? '收起记录' : '查看记录'} <span className="archive-chevron" aria-hidden="true"/></button>
          {isExpanded && <div className="record-details"><span><b>生境</b>{String(item.habitat || '未填写')}</span><span><b>数量</b>{String(item.count || 1)}</span>{item.notes && <p>{String(item.notes)}</p>}</div>}
        </div>
      </article>
    })}</div>
  </section>
}
