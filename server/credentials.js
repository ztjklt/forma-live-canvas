const names = {deepseek:'DEEPSEEK_API_KEY',openai:'OPENAI_API_KEY',gemini:'GEMINI_API_KEY'}
const endpoints = {
  deepseek:'https://api.deepseek.com/models',
  openai:'https://api.openai.com/v1/models',
  gemini:'https://generativelanguage.googleapis.com/v1beta/models',
}

// Use native bindings so a key is never put on a command line or in a file served by Vite.
export async function macEntries(){
  if(process.platform!=='darwin')return null
  try{
    const {AsyncEntry}=await import('@napi-rs/keyring')
    return Object.fromEntries(Object.keys(names).map(p=>[p,new AsyncEntry('Forma Canvas · API',p)]))
  }catch{return null}
}
export function keyStore(base,entries){
  const env={...base}, source={}, issues=new Set()
  function restore(p){
    const field=names[p]
    env[field]=base[field]||''
    source[p]=env[field]?'env':'none'
  }
  async function load(){
    await Promise.all(Object.keys(names).map(async p=>{
      restore(p)
      if(!entries)return
      try{
        const secret=await entries[p].getPassword()
        if(secret){env[names[p]]=secret;source[p]='keychain'}
      }catch{issues.add(p)}
    }))
  }
  function status(){
    return Object.fromEntries(Object.keys(names).map(p=>{
      const key=env[names[p]]||''
      return [p,{enabled:!!key,source:source[p],tail:key.length>=12?key.slice(-4):'',canPersist:!!entries&&!issues.has(p),locked:issues.has(p)}]
    }))
  }
  async function change({provider:p,action,secret,persist}){
    if(!Object.hasOwn(names,p))throw Error('请选择支持的服务商')
    const field=names[p]
    if(action==='remove'){
      if(source[p]==='keychain'){
        try{await entries[p].deleteCredential()}catch{throw Error('未能从钥匙串移除，请解锁后重试')}
      }else if(source[p]!=='memory')throw Error('环境变量中的密钥需要在原配置中移除')
      restore(p)
      // A temporary override may have covered a previously saved credential.
      if(entries&&!issues.has(p)){
        try{const saved=await entries[p].getPassword();if(saved){env[field]=saved;source[p]='keychain'}}catch{issues.add(p)}
      }
      return
    }
    const input=typeof secret==='string'?secret.trim():''
    if(input&&!/^[!-~]{12,1024}$/.test(input))throw Error('密钥格式不正确，请粘贴完整的 API Key')
    if(action==='test'){
      const key=input||env[field]
      if(!key)throw Error('请先输入密钥')
      const res=await fetch(endpoints[p],{method:'GET',redirect:'error',headers:p==='gemini'?{'x-goog-api-key':key}:{Authorization:'Bearer '+key},signal:AbortSignal.timeout(10000)})
      if(!res.ok)throw Error(res.status===401||res.status===403?'密钥无效或权限不足，请检查服务商和密钥':'连接测试未通过，请检查网络或账户状态')
      const data=await res.json()
      if(!Array.isArray(p==='gemini'?data.models:data.data))throw Error('模型列表不可用，请重试')
      return
    }
    if(action!=='save'||!input||typeof persist!=='boolean')throw Error('请输入有效密钥')
    if(persist){
      if(!entries||issues.has(p))throw Error('系统钥匙串不可用，可改用临时密钥')
      try{await entries[p].setPassword(input)}catch{throw Error('钥匙串写入失败，可改用临时密钥')}
    }
    env[field]=input
    source[p]=persist?'keychain':'memory'
  }
  return {env,load,change,status}
}
