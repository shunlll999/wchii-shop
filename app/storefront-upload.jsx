'use client'
import {useEffect} from 'react'
import {readImageFile} from '../lib/image-upload.js'
// Bridge the existing storefront script to the same byte-based upload validation as admin.
export default function StorefrontUpload(){
 useEffect(()=>{window.wiiwaveReadImageFile=readImageFile;return()=>{if(window.wiiwaveReadImageFile===readImageFile)delete window.wiiwaveReadImageFile}},[])
 return null
}
