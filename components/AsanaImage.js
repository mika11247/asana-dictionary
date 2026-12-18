'use client'

import { useEffect, useRef, useState } from 'react'
import { useAuth } from './AuthProvider'
import { acquireAsanaImage } from '../lib/asana-images'

function Original({ asana, alt = '', force = false, failed, ...props }) {
  const { user } = useAuth()
  const element = useRef(null)
  const [visible, setVisible] = useState(false)
  const [loaded, setLoaded] = useState(null)
  const [retry, setRetry] = useState(null)
  const path = asana.private_image_path
  const ownerPath = user && path?.split('/')[0] === user.id ? path : null
  const attempt = retry?.path === ownerPath ? retry.attempt : 0

  useEffect(() => {
    if (visible || !ownerPath || !element.current) return
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) setVisible(true)
    }, { rootMargin: '200px' })
    observer.observe(element.current)
    const image = element.current
    const prepare = () => setVisible(true)
    image.addEventListener('prepare-asana-print', prepare)
    return () => {
      observer.disconnect()
      image.removeEventListener('prepare-asana-print', prepare)
    }
  }, [visible, ownerPath])

  useEffect(() => {
    if (!ownerPath || (!visible && !force)) return
    let mounted = true
    let timer
    const image = acquireAsanaImage(ownerPath, user.id)
    const reconnect = () => {
      void image.url.then(url => {
        if (mounted && !url) setRetry({ path: ownerPath, attempt: 0 })
      })
    }
    window.addEventListener('online', reconnect)
    void image.url.then(url => {
      if (!mounted) return
      if (!url && attempt > 0) failed?.()
      setLoaded({ path: ownerPath, url })
      if (!url && attempt === 0) timer = setTimeout(() => setRetry({ path: ownerPath, attempt: 1 }), 500)
    })
    return () => {
      mounted = false
      clearTimeout(timer)
      window.removeEventListener('online', reconnect)
      image.release()
    }
  }, [ownerPath, user?.id, visible, force, retry, attempt, failed])

  const src = path ? (ownerPath && loaded?.path === ownerPath ? loaded.url : undefined) : asana.image_url
  if (!path && !src) return null
  return <img {...props} ref={element} alt={alt} src={src || undefined} onError={() => {
    if (attempt > 0) failed?.()
    if (ownerPath && attempt === 0) {
      setLoaded(null)
      setRetry({ path: ownerPath, attempt: 1 })
    }
  }} />
}

import { supabase } from '@/lib/supabaseClient'
import { useCallback } from 'react'

export default function AsanaImage(props) {
  const {asana,force}=props
  if(!asana.cover) return <Original {...props}/>
  return <Cover key={asana.cover.private_image_path} {...props} force={force}/>
}

function Cover({asana,force,...props}) {
  const node=useRef(null)
  const {user}=useAuth()
  const [visible,show]=useState(false)
  const [thumb,setThumb]=useState(null)
  const [fallback,fail]=useState(false)
  const onFail=useCallback(()=>fail(true),[])
  const cover=asana.cover
  useEffect(()=>{
    if(force)return
    const el=node.current
    const observer=new IntersectionObserver(([entry])=>show(entry.isIntersecting),{rootMargin:'250px'})
    observer.observe(el)
    return ()=>observer.disconnect()
  },[force])
  useEffect(()=>{
    if(!visible||force||thumb!==null||!user)return
    let active=true
    supabase.from('pose_gallery').select('thumbnail').eq('id',cover.id).eq('user_id',user.id).maybeSingle()
      .then(({data})=>{if(active)setThumb(data?.thumbnail||false)})
    return ()=>{active=false}
  },[visible,force,thumb,user,cover.id])
  if(!user||!cover.private_image_path.startsWith(user.id+'/'))return null
  return <span ref={node} className="contents" style={{display:'inline-block'}}>{
    !visible&&!force ? <span className={'block '+props.className}/> :
    thumb&&!force ? <img {...props} alt={props.alt||''} loading="lazy" decoding="async" src={'data:image/webp;base64,'+thumb} onError={()=>setThumb(false)}/> :
    !force&&thumb===null ? <span className={'block '+props.className}/> :
    fallback ? (asana.private_image_path||asana.image_url?<Original {...props} force={force} asana={asana}/>:<span>画像を読み込めません</span>) :
    <Original {...props} force={force} asana={cover} failed={onFail}/>
  }</span>
}
