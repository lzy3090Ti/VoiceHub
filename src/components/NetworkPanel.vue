<script setup lang="ts">
import { Copy, QrCode, RadioTower, ShieldCheck, Wifi } from 'lucide-vue-next'

defineProps<{
  serverStatus: ServerStatus
  serverStarting: boolean
}>()

const emit = defineEmits<{
  start: []
  stop: []
  copyUrl: []
}>()
</script>

<template>
  <section class="panel network-panel">
    <header class="panel-header">
      <div>
        <span class="eyebrow">Phone Access</span>
        <h2>手机扫码接入</h2>
      </div>
      <RadioTower :size="19" :class="{ 'status-icon': true, active: serverStatus.running }" />
    </header>

    <div class="qr-wrap" :class="{ empty: !serverStatus.running }">
      <img v-if="serverStatus.running && serverStatus.qrDataUrl" :src="serverStatus.qrDataUrl" alt="接入二维码" />
      <div v-else class="qr-placeholder">
        <QrCode :size="46" />
        <span>{{ serverStarting ? '正在启动服务' : '服务未开启' }}</span>
      </div>
    </div>

    <div v-if="serverStatus.wifiQrDataUrl" class="hotspot-qr">
      <div class="hotspot-qr-title">
        <Wifi :size="16" />
        <span>先连电脑热点</span>
      </div>
      <div class="hotspot-qr-grid">
        <img :src="serverStatus.wifiQrDataUrl" alt="Windows 热点二维码" />
        <p>手机扫码后先连接电脑热点，再扫上方的课堂推流二维码。</p>
      </div>
    </div>

    <div class="network-facts">
      <div>
        <span>内网地址</span>
        <strong>{{ serverStatus.url || '等待启动' }}</strong>
      </div>
      <div>
        <span>接入保护</span>
        <strong class="inline-fact">
          <ShieldCheck :size="15" />
          {{ serverStatus.passwordEnabled ? '已设置密码' : '未设置密码' }}
        </strong>
      </div>
    </div>

    <div class="network-actions">
      <button
        v-if="!serverStatus.running"
        class="primary-button full"
        type="button"
        :disabled="serverStarting"
        @click="emit('start')"
      >
        <RadioTower :size="17" />
        {{ serverStarting ? '启动中…' : '开启内网服务' }}
      </button>
      <template v-else>
        <button class="soft-button" type="button" @click="emit('copyUrl')">
          <Copy :size="16" />
          复制地址
        </button>
        <button class="ghost-button" type="button" @click="emit('stop')">停止服务</button>
      </template>
    </div>
  </section>
</template>
