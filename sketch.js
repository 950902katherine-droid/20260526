let rainData = null;
let cwaMetaData = null;
let combinedData = [];
let myMap;
let canvas;

// 台北市主要測站經緯度座標對照表 (用於精確定位)
const stationCoords = {
  "湖田國小": { lat: 25.1528, lon: 121.5323 },
  "大屯國小": { lat: 25.1741, lon: 121.4925 },
  "桃源國中": { lat: 25.1397, lon: 121.4914 },
  "北投國小": { lat: 25.1321, lon: 121.5005 },
  "陽明高中": { lat: 25.0945, lon: 121.5148 },
  "太平國小": { lat: 25.0610, lon: 121.5111 },
  "民生國中": { lat: 25.0602, lon: 121.5606 },
  "中正國中": { lat: 25.0336, lon: 121.5201 },
  "三興國小": { lat: 25.0303, lon: 121.5583 },
  "格致國中": { lat: 25.1362, lon: 121.5387 },
  "平等國小": { lat: 25.1278, lon: 121.5714 },
  "至善國中": { lat: 25.1014, lon: 121.5489 },
  "碧湖國小": { lat: 25.0811, lon: 121.5878 },
  "東湖國小": { lat: 25.0689, lon: 121.6169 },
  "瑠公國中": { lat: 25.0372, lon: 121.5847 },
  "舊莊國小": { lat: 25.0402, lon: 121.6186 },
  "博嘉國小": { lat: 25.0000, lon: 121.5886 },
  "北政國中": { lat: 24.9861, lon: 121.5786 },
  "長安國小": { lat: 25.0489, lon: 121.5283 },
  "萬華國中": { lat: 25.0278, lon: 121.4986 },
  "台灣大學(新)": { lat: 25.0175, lon: 121.5397 },
  "雙園": { lat: 25.0232, lon: 121.4925 },
  "中洲": { lat: 25.1235, lon: 121.4608 }
};

// 地圖初始設定：以台北市中心為準
const options = {
  lat: 25.0478,
  lng: 121.5319,
  zoom: 12,
  style: "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
};

function setup() {
  // 建立全螢幕畫布
  canvas = createCanvas(windowWidth, windowHeight);

  // 初始化 Mappa 實例，並將地圖疊加在畫布下方
  const mappa = new Mappa('Leaflet');
  myMap = mappa.tileMap(options);
  myMap.overlay(canvas);
  
  // 使用不同的代理伺服器嘗試解決 CORS 與 413 問題
  const rainProxy = 'https://api.codetabs.com/v1/proxy?quest='; // 改用更穩定的代理
  const metaProxy = 'https://thingproxy.freeboard.io/fetch/'; // 備援大型資料代理

  // 台北市雨量 API 網址
  const apiUrl = 'https://wic.gov.taipei/OpenData/API/Rain/Get?stationNo=&loginId=open_rain&dataKey=85452C1D';
  
  // 中央氣象署測站資料 API (用於取得經緯度)
  // 注意：此處的 Authorization Key 必須是有效的，否則會導致連線失敗
  const cwaUrl = 'https://opendata.cwa.gov.tw/api/v1/rest/datastore/O-A0002-001?Authorization=rdec-key-123-45678-011121314';
  
  // 同時取得兩份資料
  loadJSON(metaProxy + encodeURIComponent(cwaUrl), (meta) => {
    console.log("CWA 資料載入成功");
    if (meta && meta.records && meta.records.Station) {
      cwaMetaData = meta.records.Station;
    }
    checkAndCombineData();
  }, (err) => {
    console.warn("CWA API 載入失敗或超時，程式將優先使用 stationCoords 對照表");
    checkAndCombineData();
  });

  loadJSON(rainProxy + encodeURIComponent(apiUrl), (rain) => {
    console.log("台北市雨量資料載入成功");
    // 有些代理伺服器會把陣列包在 contents 或 data 屬性裡
    if (Array.isArray(rain)) {
      rainData = rain;
    } else if (rain.contents && Array.isArray(rain.contents)) {
      rainData = rain.contents;
    } else if (rain.data && Array.isArray(rain.data)) {
      rainData = rain.data;
    } else {
      console.error("無法辨識的台北市雨量資料格式", rain);
    }
    checkAndCombineData();
  }, (err) => {
    console.error("台北市雨量 API 載入失敗:", err);
    // 即使失敗也執行整合，這樣才能使用 stationCoords 顯示預設點位
    checkAndCombineData();
  });
}

function draw() {
  // 清除畫布背景，讓底層的地圖能夠透出來
  clear();
  
  if (combinedData.length === 0) {
    textAlign(CENTER, CENTER);
    textSize(20);
    fill(100);
    text("正在整合測站與雨量資料...", width / 2, height / 2);
    return;
  }

  let hoveredStation = null;
  const radius = 12;

  // 遍歷組合後的資料並標示在地圖上
  for (let station of combinedData) {
    // 將經緯度轉換為畫布像素位置
    let pos = myMap.latLngToPixel(station.lat, station.lon);
    
    // 檢查滑鼠是否在圓點上
    let d = dist(mouseX, mouseY, pos.x, pos.y);
    if (d < radius / 2) {
      hoveredStation = station;
      fill(255, 255, 0); // 懸停時變黃色
    } else {
      fill(255, 0, 0, 200); // 預設紅色圓標
    }
    
    noStroke();
    ellipse(pos.x, pos.y, radius, radius);
  }

  // 如果有站點被懸停，顯示資料視窗
  if (hoveredStation) {
    drawTooltip(mouseX, mouseY, hoveredStation);
  }
}

// 整合兩份資料的邏輯
function checkAndCombineData() {
  combinedData = [];
  
  // 決定資料來源：如果有 API 資料就用 API，否則用手動座標表當作基礎
  let source = [];
  if (rainData && Array.isArray(rainData)) {
    source = rainData;
  } else {
    // 如果 API 失敗，建立一個包含所有已知測站但雨量為 "無資料" 的列表
    source = Object.keys(stationCoords).map(name => ({
      stationName: name,
      now: "無資料"
    }));
  }

  if (source.length > 0) {
    for (let r of source) {
      let lat = null;
      let lon = null;
      // 1. 優先使用手動建立的座標對照表 (確保最準確且不因 API 失敗而消失)
      if (stationCoords[r.stationName]) {
        lat = stationCoords[r.stationName].lat;
        lon = stationCoords[r.stationName].lon;
      } 
      // 2. 如果對照表沒有，嘗試使用 CWA API 抓取的座標
      else if (cwaMetaData) {
        let meta = cwaMetaData.find(m => m.StationName === r.stationName);
        if (meta) {
          lat = Number(meta.GeoCoordinate.Coordinate[1].StationLatitude);
          lon = Number(meta.GeoCoordinate.Coordinate[0].StationLongitude);
        }
      }
      // 3. 最後使用台北市 API 內建的座標作為備援
      if (lat === null || lon === null) {
        lat = Number(r.lat);
        lon = Number(r.lon);
      }

      // 只要有有效座標就加入顯示清單
      if (!isNaN(lat) && !isNaN(lon) && lat !== 0) {
        combinedData.push({
          name: r.stationName,
          now: r.now,
          lat: lat,
          lon: lon
        });
      }
    }
  }
}

// 繪製懸停資料顯示框
function drawTooltip(x, y, station) {
  let txt = `測站: ${station.name}\n雨量: ${station.now} mm`;
  textSize(14);
  let boxW = textWidth(station.name) + 60;
  let boxH = 50;

  push();
  translate(x + 10, y - boxH - 10);
  fill(0, 180);
  noStroke();
  rect(0, 0, boxW, boxH, 5);
  
  fill(255);
  textAlign(LEFT, TOP);
  text(txt, 10, 10);
  pop();
}

// 當視窗大小改變時，自動調整畫布大小
function windowResized() {
  resizeCanvas(windowWidth, windowHeight);
}
