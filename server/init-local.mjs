import express from 'express'
import { installApi } from './api.mjs'
import { cloud, dataDir } from './db.mjs'
import { lockLocal } from './lock.mjs'

if (cloud) throw Error('Для облачной базы используйте bootstrap.mjs')
const release = await lockLocal()
try {
  const api = await installApi(express())
  try {
    const site = await api.getPublic()
    console.log(
      'Локальная база готова',
      dataDir,
      'проектов',
      site.projects.length,
      'услуг',
      site.services.length,
    )
  } finally {
    await api.close()
  }
} finally {
  await release()
}
