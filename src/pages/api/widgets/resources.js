import { statfsSync } from "fs";
import os from "os";
import si from "systeminformation";

import { withAuth } from "utils/auth";
import createLogger from "utils/logger";

const logger = createLogger("resources");

const cache = new Map();
const inflight = new Map();

let lastCpuTimes = null;
let lastCpuUsage = 0;

function readCpuTimes() {
  const cpus = os.cpus();
  let idle = 0;
  let total = 0;
  for (const cpu of cpus) {
    const t = cpu.times;
    idle += t.idle;
    total += t.user + t.nice + t.sys + t.idle + t.irq;
  }
  return { idle, total };
}

function getFastCpuLoad() {
  const current = readCpuTimes();
  if (!lastCpuTimes) {
    lastCpuTimes = current;
    lastCpuUsage = current.total > 0 ? Math.max(0, Math.min(100, ((current.total - current.idle) / current.total) * 100)) : 0;
  } else {
    const dIdle = current.idle - lastCpuTimes.idle;
    const dTotal = current.total - lastCpuTimes.total;
    if (dTotal > 0) {
      lastCpuUsage = Math.max(0, Math.min(100, ((dTotal - dIdle) / dTotal) * 100));
      lastCpuTimes = current;
    }
  }
  const loadAvg = os.loadavg();
  return {
    usage: Number(lastCpuUsage.toFixed(1)),
    load: Number((loadAvg?.[0] ?? 0).toFixed(2)),
  };
}

function getFastDiskStat(requested) {
  try {
    let targetPath = requested;
    if (process.platform === "win32" && (requested === "/" || !/^[A-Za-z]:/.test(requested))) {
      targetPath = `${(process.env.SystemDrive || "C:").replace(/[\\/]+$/, "")}\\`;
    }
    const st = statfsSync(/* turbopackIgnore: true */ targetPath);
    const bsize = Number(st.bsize || 4096);
    const size = Number(st.blocks || 0) * bsize;
    const available = Number(st.bavail ?? st.bfree ?? 0) * bsize;
    if (size > 0) {
      return {
        fs: targetPath,
        type: "native",
        size,
        used: Math.max(0, size - available),
        available,
        use: Number((((size - available) / size) * 100).toFixed(1)),
        mount: requested,
      };
    }
  } catch {
    // Fall back to cached systeminformation.fsSize()
  }
  return null;
}

async function cachedCall(key, ttlMs, fn) {
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && now - hit.at < ttlMs) {
    return hit.value;
  }
  const pending = inflight.get(key);
  if (pending) {
    return pending;
  }
  const promise = Promise.resolve()
    .then(fn)
    .then((value) => {
      cache.set(key, { value, at: Date.now() });
      inflight.delete(key);
      return value;
    })
    .catch((err) => {
      inflight.delete(key);
      throw err;
    });
  inflight.set(key, promise);
  return promise;
}

function isMissingNetworkStat(networkData) {
  return (
    networkData.operstate === "unknown" &&
    networkData.rx_bytes === 0 &&
    networkData.rx_dropped === 0 &&
    networkData.rx_errors === 0 &&
    networkData.tx_bytes === 0 &&
    networkData.tx_dropped === 0 &&
    networkData.tx_errors === 0 &&
    networkData.rx_sec === null &&
    networkData.tx_sec === null &&
    networkData.ms === 0
  );
}

async function handler(req, res) {
  const { type, target, interfaceName = "default" } = req.query;

  if (type === "cpu") {
    const cpu = await cachedCall("cpu", 1800, () => getFastCpuLoad());
    return res.status(200).json({ cpu });
  }

  if (type === "disk") {
    const requested = typeof target === "string" && target ? target : "/";
    const drive = await cachedCall(`disk:${requested}`, 30000, async () => {
      const fastDrive = getFastDiskStat(requested);
      if (fastDrive) {
        return fastDrive;
      }
      const fsSize = await si.fsSize();
      logger.debug("fsSize:", JSON.stringify(fsSize));
      let matched = fsSize.find((fs) => fs.mount === requested);
      if (!matched && requested === "/" && fsSize.length > 0) {
        matched = fsSize[0];
      }
      return matched || null;
    });

    if (!drive) {
      logger.warn(`Drive not found for target: ${requested}`);
      return res.status(404).json({ error: "Resource not available." });
    }

    return res.status(200).json({ drive });
  }

  if (type === "memory") {
    const memory = await cachedCall("memory", 2500, async () => {
      if (process.platform === "win32") {
        const total = os.totalmem();
        const free = os.freemem();
        const used = Math.max(0, total - free);
        return {
          total,
          free,
          used,
          active: used,
          available: free,
        };
      }
      const mem = await si.mem();
      logger.debug("memory:", JSON.stringify(mem));
      return mem;
    });
    return res.status(200).json({ memory });
  }

  if (type === "cputemp") {
    const cputemp = await cachedCall("cputemp", 4000, async () => {
      const temp = await si.cpuTemperature();
      logger.debug("cputemp:", JSON.stringify(temp));
      return temp;
    });
    return res.status(200).json({ cputemp });
  }

  if (type === "uptime") {
    return res.status(200).json({
      uptime: os.uptime(),
    });
  }

  if (type === "network") {
    const netResult = await cachedCall(`network:${interfaceName}`, 3000, async () => {
      let networkData = await si.networkStats("*");
      let interfaceDefault;
      logger.debug("networkData:", JSON.stringify(networkData));
      if (interfaceName && interfaceName !== "default") {
        networkData = networkData.filter((network) => network.iface === interfaceName).at(0);
        if (!networkData) {
          const directNetworkData = await si.networkStats(interfaceName);
          logger.debug("directNetworkData:", JSON.stringify(directNetworkData));
          networkData = Array.isArray(directNetworkData) ? directNetworkData.at(0) : null;

          if (!networkData || isMissingNetworkStat(networkData)) {
            networkData = null;
          }
        }
        if (!networkData) {
          return { error: "Interface not found" };
        }
      } else {
        interfaceDefault = await si.networkInterfaceDefault();
        networkData = networkData.filter((network) => network.iface === interfaceDefault).at(0);
        if (!networkData) {
          return { error: "Default interface not found" };
        }
      }
      return {
        network: networkData,
        interface: interfaceName !== "default" ? interfaceName : interfaceDefault,
      };
    });

    if (netResult?.error) {
      return res.status(404).json({ error: netResult.error });
    }
    return res.status(200).json(netResult);
  }

  return res.status(400).json({
    error: "invalid type",
  });
}

export default withAuth(handler);
