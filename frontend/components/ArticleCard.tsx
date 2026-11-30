import { Bookmark,ArrowUpRight,Clock3 } from 'lucide-react'
import type { Article } from '../types'
import { CATEGORY_LABELS } from '../types'
import ArticleImage from './ArticleImage'
import { formatDate } from '../utils'
import { impactFor } from '../utils'
export default function ArticleCard({article,saved,toggle}:{article:Article;saved:boolean;toggle:(article:Article)=>void}){
  return <article className="news-card">
    <a href={article.source_url} target="_blank" rel="noopener noreferrer" aria-label={`Ler ${article.title}`} className="news-picture"><ArticleImage article={article}/></a>
    <button className={`save-btn ${saved?'is-saved':''}`} onClick={()=>toggle(article)} aria-label={saved?'Remover dos salvos':'Salvar notícia'} title={saved?'Remover dos salvos':'Salvar notícia'}><Bookmark size={17} fill={saved?'currentColor':'none'}/></button>
    <div className="news-content">
      <div className="card-meta"><span className={`cat-label cat-${article.category}`}>{CATEGORY_LABELS[article.category]}</span><span className="meta-dot"/><Clock3 size={12}/>{formatDate(article.published_at,true)}</div>
      <h3><a href={article.source_url} target="_blank" rel="noopener noreferrer">{article.title}</a></h3>
      <p className="card-excerpt">{article.excerpt}</p>
      <div className="impact-mini"><span>↗</span><strong>Para a GCL:</strong> {impactFor(article)}</div>
      <div className="card-footer"><span className="source-name">{article.source_name}</span><a href={article.source_url} target="_blank" rel="noopener noreferrer">Ler matéria <ArrowUpRight size={14}/></a></div>
    </div>
  </article>
}
