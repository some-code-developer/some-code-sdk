const dayjs = require("dayjs");
const { setTimeout } = require("timers/promises");
actionParameters.ExecutionResult = SUCCESS;

function isChecked(value) {
  return value === true || value === "true" || value === 1 || value === "1";
}

function parseTime(value, name) {
  const match = /^(\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value);
  if (!match || Number(match[1]) > 23 || Number(match[2]) > 59 || Number(match[3] || 0) > 59) throw new Error(`Invalid ${name}`);
  return [Number(match[1]), Number(match[2]), Number(match[3] || 0), 0];
}

function getNextExecution(now) {
  const startAt = new Date(actionParameters.startAt);
  if (!Number.isFinite(startAt.getTime())) throw new Error("Invalid start date time");
  const months = [
    actionParameters.jan,
    actionParameters.feb,
    actionParameters.mar,
    actionParameters.apr,
    actionParameters.may,
    actionParameters.jun,
    actionParameters.jul,
    actionParameters.aug,
    actionParameters.sep,
    actionParameters.oct,
    actionParameters.nov,
    actionParameters.dec,
  ].map(isChecked);
  if (!months.some(Boolean)) throw new Error("Select at least one month");
  const specificDay = isChecked(actionParameters.monthlyType);
  const monthDayNo = Number(actionParameters.monthDayNo);
  const dayNo = Number(actionParameters.dayNo);
  const weekDay = Number(actionParameters.weekDay);
  if (specificDay) {
    if (!Number.isInteger(monthDayNo) || monthDayNo < 1 || monthDayNo > 31) throw new Error("Day of the month must be an integer from 1 to 31");
    const maximumDays = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
    if (!months.some((selected, index) => selected && monthDayNo <= maximumDays[index]))
      throw new Error("Selected months do not contain the requested day");
  } else {
    if (!Number.isInteger(dayNo) || dayNo < 1 || dayNo > 5) throw new Error("Day No must be an integer from 1 to 5");
    if (!Number.isInteger(weekDay) || weekDay < 1 || weekDay > 8) throw new Error("Week Day must be an integer from 1 to 8");
  }

  const repeatType = String(actionParameters.repeatType ?? "0");
  if (!["0", "1", "2"].includes(repeatType)) throw new Error("Invalid repeat type");
  let interval;
  let repeatStart;
  let repeatUntil;
  if (repeatType !== "0") {
    const repeatEvery = Number(actionParameters.repeatEvery);
    if (!Number.isSafeInteger(repeatEvery) || repeatEvery < 1) throw new Error("Repeat Every must be a positive integer");
    interval = repeatEvery * (repeatType === "1" ? 60000 : 3600000);
    if (!Number.isSafeInteger(interval)) throw new Error("Repeat interval is too large");
    repeatStart = parseTime(actionParameters.repeatStart, "repeat start time");
    repeatUntil = parseTime(actionParameters.repeatUntil, "repeat end time");
    const seconds = (time) => time[0] * 3600 + time[1] * 60 + time[2];
    if (seconds(repeatStart) > seconds(repeatUntil)) throw new Error("Repeat end time must not be before repeat start time");
  }

  let endDate;
  if (isChecked(actionParameters.useEndDate)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(actionParameters.endDate)) throw new Error("Invalid end date");
    endDate = new Date(`${actionParameters.endDate}T23:59:59.999`);
    if (!Number.isFinite(endDate.getTime()) || endDate.getDate() !== Number(actionParameters.endDate.slice(8))) throw new Error("Invalid end date");
  }

  // Schedule times have second precision; a run within the due second is on time.
  const earliest = new Date(Math.max(Math.floor(now.getTime() / 1000) * 1000, startAt.getTime()));
  const month = new Date(earliest);
  month.setDate(1);
  month.setHours(0, 0, 0, 0);
  // Eight years covers the longest gap between leap days, including century years.
  for (let offset = 0; offset <= 96; offset++) {
    if (endDate && month > endDate) break;
    if (months[month.getMonth()]) {
      const lastDay = new Date(month);
      lastDay.setMonth(lastDay.getMonth() + 1, 0);
      const daysInMonth = lastDay.getDate();
      let dateNo;
      if (specificDay) dateNo = monthDayNo;
      else if (weekDay === 8) dateNo = dayNo === 5 ? daysInMonth : dayNo;
      else if (dayNo === 5) {
        const lastWeekday = ((lastDay.getDay() + 6) % 7) + 1;
        dateNo = daysInMonth - ((lastWeekday - weekDay + 7) % 7);
      } else {
        const firstWeekday = ((month.getDay() + 6) % 7) + 1;
        dateNo = 1 + ((weekDay - firstWeekday + 7) % 7) + (dayNo - 1) * 7;
      }
      // A requested date such as February 31 must not roll into another month.
      if (dateNo <= daysInMonth) {
        const day = new Date(month);
        day.setDate(dateNo);
        const candidate = new Date(day);
        candidate.setHours(startAt.getHours(), startAt.getMinutes(), startAt.getSeconds(), startAt.getMilliseconds());
        let windowEnd;
        if (interval) {
          const windowStart = new Date(day);
          windowStart.setHours(...repeatStart);
          windowEnd = new Date(day);
          windowEnd.setHours(...repeatUntil);
          const lowerBound = Math.max(earliest.getTime(), windowStart.getTime());
          const steps = Math.max(0, Math.ceil((lowerBound - candidate.getTime()) / interval));
          candidate.setTime(candidate.getTime() + steps * interval);
        }
        if (candidate >= earliest && (!windowEnd || candidate <= windowEnd) && (!endDate || candidate <= endDate)) return candidate;
      }
    }
    month.setMonth(month.getMonth() + 1);
  }
  throw new Error("No execution available within the schedule and end date");
}

try {
  const startDateTime = getNextExecution(new Date());
  if (new Date() < startDateTime && !isChecked(actionParameters.wait))
    throw new Error(`Current time: ${dayjs().toISOString()} < Start Date Time: ${dayjs(startDateTime).toISOString()}`);
  if (new Date() < startDateTime) logger.info(`Waiting until: ${dayjs(startDateTime).toISOString()}`);
  while (new Date() < startDateTime) {
    const paused = typeof isPaused === "function" ? isPaused() : isPaused;
    if (paused) throw new Error("Execution aborted");
    await setTimeout(Math.min(1000, startDateTime.getTime() - Date.now()));
  }
  logger.info(`Current time: ${dayjs().toISOString()}`);
} catch (e) {
  actionParameters.ExecutionResult = ERROR;
  actionParameters.ExecutionMessage = e.message;
  stepExecutionInfo.message = e.message;
  logger.error(e.message);
  logger.error(e.stack.replace(e.message, ""));
}
return actionParameters.ExecutionResult;
