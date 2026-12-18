import { supabase } from './supabaseClient'

export const kinds = { material:'教材画像', original:'オリジナル', meditation_scenery:'誘導瞑想情景', reference:'参考画像' }

export async function withLibrary(rows, owner) {
  if (process.env.NEXT_PUBLIC_POSE_LIBRARY !== 'true' || !owner || !rows.length) return rows
  const [practice, gallery] = await Promise.all(['pose_practice','pose_gallery'].map(async table => {
    const result = []
    for (let start=0; ; start+=500) {
      const { data, error } = await supabase.from(table)
        .select(table==='pose_gallery' ? 'id,asana_id,private_image_path,kind,source,is_primary,checksum' : 'asana_id,stars,first_at,updated_at')
        .eq('user_id', owner).order(table==='pose_gallery'?'id':'asana_id').range(start,start+499)
      if (error) return null
      result.push(...data)
      if(data.length<500) return result
    }
  }))
  if(!gallery || !practice) return rows
  const byPose = new Map(practice.map(x=>[x.asana_id,x]))
  const groups = new Map()
  for(const image of gallery) {
    if(!groups.has(image.asana_id)) groups.set(image.asana_id,[])
    groups.get(image.asana_id).push(image)
  }
  return rows.map(row=>{
    const pictures=groups.get(row.id)||[]
    return {...row, gallery:pictures, cover:pictures.find(t=>t.is_primary), practice:byPose.get(row.id)||{stars:0}}
  })
}

export async function checksum(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('')
}
